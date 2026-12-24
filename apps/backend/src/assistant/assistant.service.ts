import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ContentBlock, Message, ToolConfiguration } from '@aws-sdk/client-bedrock-runtime';
import { BedrockLunaService } from '../ai/bedrock-luna.service';
import type { Configuration } from '../config/configuration';
import { GET_BACK_SHORTLY, TECHNICAL_FAILURE } from './assistant-fallback';
import { collectCards, signInCard } from './assistant-cards';
import { asksPlatformHeadcount } from './assistant-admin-headcount';
import { guestAsksForPersonalData, staticKnowledgeTopic } from './assistant-intents';
import { needsKnowledgeGrounding } from './needs-knowledge-grounding';
import { sanitizeAssistantReply } from './sanitize-assistant-reply';
import { rentalPromptAddendum } from './assistant-rental-prompt';
import { alignRentalCountClaim, listedToolNames, sanitizeRentalModelText } from './assistant-rental-guard';
import { claimsItemsWithoutCards, couldNotFindReply } from './assistant-card-claims';
import { broaderCatalogTerms } from './assistant-catalog-query';
import { skippedSearchTool, skippedSearchNudge } from './assistant-skipped-search';
import { AssistantToolsService } from './assistant-tools.service';
import type { AssistantRentalTurn } from './assistant-rental.service';
import type {
  AssistantCard,
  AssistantChatInput,
  AssistantListMeta,
  AssistantLocale,
  AssistantRentalMeta,
  AssistantReply,
  AssistantToolResult,
  AssistantTurnInput,
} from './assistant.types';
import { SiteEventsService } from '../site-events/site-events.service';
import { emitServerSiteEvent } from '../site-events/server-site-events.helper';
import {
  AssistantQueryLogService,
  type AssistantIntent,
} from './assistant-query-log.service';

/** Per-turn details collected while answering, used only for assistant_query_logs. */
type QueryLogTrace = {
  toolsUsed: Set<string>;
  hadError: boolean;
};

const NO_REPLY_TOKEN = '[[NO_REPLY]]';

@Injectable()
export class AssistantService implements OnModuleInit {
  private readonly logger = new Logger(AssistantService.name);

  constructor(
    private readonly config: ConfigService<Configuration>,
    private readonly bedrock: BedrockLunaService,
    private readonly tools: AssistantToolsService,
    private readonly siteEvents: SiteEventsService,
    // Optional so existing specs that construct the service directly keep working.
    private readonly queryLog?: AssistantQueryLogService
  ) {}

  onModuleInit(): void {
    const settings = this.config.get('assistant', { infer: true });
    this.logger.log(
      `Assistant config: enabled=${settings?.enabled === true} whatsappReplies=${settings?.whatsappRepliesEnabled === true} envENABLED=${process.env.ASSISTANT_ENABLED} envWA=${process.env.ASSISTANT_WHATSAPP_REPLIES_ENABLED}`
    );
  }

  isEnabled(): boolean {
    return this.config.get('assistant.enabled', { infer: true }) === true;
  }

  isWhatsAppRepliesEnabled(): boolean {
    const enabled =
      this.config.get('assistant.enabled', { infer: true }) === true;
    const whatsappReplies =
      this.config.get('assistant.whatsappRepliesEnabled', { infer: true }) ===
      true;
    return enabled && whatsappReplies;
  }

  async chat(input: AssistantChatInput): Promise<AssistantReply> {
    const startedAt = Date.now();
    const trace: QueryLogTrace = { toolsUsed: new Set(), hadError: false };
    try {
      const reply = await this.respond(input, input.locale, trace);
      this.recordQueryLog(input, reply, trace, startedAt);
      return reply;
    } catch (error) {
      trace.hadError = true;
      this.recordQueryLog(input, null, trace, startedAt);
      throw error;
    }
  }

  /**
   * Fire-and-forget: logging never delays or breaks the chat reply.
   * Skipped when the client disconnected before a reply was produced.
   */
  private recordQueryLog(
    input: AssistantChatInput,
    reply: AssistantReply | null,
    trace: QueryLogTrace,
    startedAt: number
  ): void {
    if (!this.queryLog) return;
    if (reply?.silent && input.signal?.aborted) return;
    try {
      const identity = input.identity;
      const latest = latestUserText(input.messages);
      const userTurns = input.messages.filter((m) => m.role === 'user').length;
      void this.queryLog
        .record({
          threadId: input.threadId ?? null,
          turnIndex: Math.max(1, userTurns),
          channel: input.channel,
          userId: identity.userId ?? null,
          persona: identity.userId
            ? identity.canAccessPlatformStats
              ? 'admin'
              : identity.accountType ?? null
            : 'guest',
          locale: reply?.locale ?? this.resolveLocale(input, input.locale),
          countryCode:
            identity.market?.country_code ??
            input.marketContext?.country_code ??
            identity.country ??
            null,
          userMessage: latest,
          assistantReply: reply && !reply.silent && !trace.hadError ? reply.reply : null,
          intent: this.classifyIntent(input.messages, trace.toolsUsed),
          toolsUsed: [...trace.toolsUsed],
          cardsCount: reply?.cards?.length ?? 0,
          handoff: reply?.handoff === true,
          hadError: trace.hadError,
          latencyMs: Date.now() - startedAt,
        })
        .catch((error: any) =>
          this.logger.warn('Assistant query log failed: ' + (error?.message ?? error))
        );
    } catch (error: any) {
      this.logger.warn('Assistant query log skipped: ' + (error?.message ?? error));
    }
  }

  runTurn(input: AssistantTurnInput): Promise<AssistantReply> {
    return this.respond(input, input.localeHint);
  }

  fallbackTechnical(locale: AssistantLocale): string {
    return TECHNICAL_FAILURE[locale];
  }

  fallbackNoAnswer(locale: AssistantLocale): string {
    return GET_BACK_SHORTLY[locale];
  }

  detectLocaleFromText(
    text: string,
    hint?: AssistantLocale | null
  ): AssistantLocale {
    if (looksFrench(text)) return 'fr';
    if (looksEnglish(text)) return 'en';
    return hint === 'fr' ? 'fr' : 'en';
  }

  private async respond(
    input: Omit<AssistantChatInput, 'locale'>,
    localeHint?: AssistantLocale | null,
    trace?: QueryLogTrace
  ): Promise<AssistantReply> {
    const locale = this.resolveLocale(input, localeHint);
    const guestReply = this.guestPersonalReply(input, locale);
    if (guestReply) return guestReply;
    if (this.isTechnicalIssue(input)) {
      return this.fallback(input.channel, locale, true);
    }
    if (!this.isEnabled()) return this.fallback(input.channel, locale, false);
    try {
      return await this.runLoop(input, locale, trace);
    } catch (error: any) {
      if (trace) trace.hadError = true;
      this.logger.error(`Assistant chat failed: ${error.message}`, error.stack);
      return this.fallback(input.channel, locale, true);
    }
  }

  private async runLoop(
    input: Omit<AssistantChatInput, 'locale'>,
    locale: AssistantLocale,
    trace?: QueryLogTrace
  ): Promise<AssistantReply> {
    const settings = this.config.get('assistant', { infer: true });
    const messages = this.toMessages(input.messages, settings?.maxHistoryMessages);
    let handoff = false;
    let usedKnowledge = false;
    let groundedStatic = false;
    let groundedAdmin = false;
    let cards: AssistantCard[] = [];
    let rentalMeta: AssistantRentalMeta | undefined;
    let listMeta: AssistantListMeta | undefined;
    const toolsUsed = trace?.toolsUsed ?? new Set<string>();
    let groundedSearch = false;
    const maxLoops = Math.max(1, settings?.maxToolIterations || 5);
    const toolConfig = await this.tools.buildToolConfig(input.identity, input.channel);
    const hasShoppingTools = toolConfig.tools?.some(
      (t) => t.toolSpec?.name === 'search_catalog'
    ) ?? false;
    const rentalOn = toolConfig.tools?.some((t) => t.toolSpec?.name === 'quote_rental') ?? false;
    const rentalAddendum = rentalOn ? rentalPromptAddendum(input.identity.market?.country_code) : '';
    const turn = rentalTurn(input);
    for (let index = 0; index < maxLoops; index++) {
      const stopped = this.stoppedReply(input.signal, locale);
      if (stopped) return stopped;
      const result = await this.bedrock.converseWithTools({
        model: settings?.model || undefined,
        system: this.systemPrompt(input, locale, hasShoppingTools) + rentalAddendum,
        messages,
        toolConfig,
        maxTokens: 700,
        temperature: 0.2,
      });
      if (!result.toolUses.length) {
        const stoppedBeforeGrounding = this.stoppedReply(input.signal, locale);
        if (stoppedBeforeGrounding) return stoppedBeforeGrounding;
        if (
          !groundedAdmin &&
          (await this.injectAdminHeadcount(input, locale, messages))
        ) {
          groundedAdmin = true;
          toolsUsed.add('get_admin_growth_summary');
          continue;
        }
        if (
          !groundedStatic &&
          (await this.injectStaticKnowledge(input, locale, messages))
        ) {
          groundedStatic = true;
          continue;
        }
        if (
          await this.injectKnowledgeIfNeeded(
            input,
            locale,
            messages,
            usedKnowledge
          )
        ) {
          usedKnowledge = true;
          continue;
        }
        if (!groundedSearch) {
          const searched = await this.injectSearchIfSkipped(
            input,
            locale,
            messages,
            turn,
            toolsUsed,
            toolConfig
          );
          if (searched) {
            groundedSearch = true;
            toolsUsed.add(searched.name);
            cards = collectCards([cards, searched.cards]);
            if (searched.rental) rentalMeta = mergeRentalMeta(rentalMeta, searched.rental);
            continue;
          }
        }
        const reply = this.finalize(
          result.text,
          handoff,
          input.channel,
          locale,
          cards,
          rentalMeta,
          rentalOn,
          listMeta,
          toolsUsed
        );
        this.emitMessageClassified(input, locale, toolsUsed, handoff);
        return reply;
      }
      messages.push({ role: 'assistant', content: result.assistantContent });
      const stoppedBeforeTools = this.stoppedReply(input.signal, locale);
      if (stoppedBeforeTools) return stoppedBeforeTools;
      const executed = await this.executeTools(
        result.toolUses,
        input,
        locale,
        turn,
        input.signal
      );
      const stoppedAfterTools = this.stoppedReply(input.signal, locale);
      if (stoppedAfterTools) return stoppedAfterTools;
      result.toolUses.forEach(use => toolsUsed.add(use.name));
      usedKnowledge ||= executed.usedKnowledge;
      groundedStatic ||= executed.usedStaticKnowledge;
      handoff ||= executed.handoff;
      cards = collectCards([cards, executed.cards]);
      if (executed.rental) rentalMeta = executed.rental;
      if (executed.listMeta) listMeta = executed.listMeta;
      messages.push({ role: 'user', content: executed.content });
    }
    this.emitMessageClassified(input, locale, toolsUsed, handoff);
    return this.fallback(input.channel, locale, false, handoff, cards, listMeta);
  }

  /**
   * Emit assistant.message.classified event for intent share metrics (#451).
   * Intent is derived from tools used and user message content.
   */
  private emitMessageClassified(
    input: Omit<AssistantChatInput, 'locale'>,
    locale: AssistantLocale,
    toolsUsed: Set<string>,
    handoff: boolean
  ): void {
    const intent = this.classifyIntent(input.messages, toolsUsed);
    const threadId = 'threadId' in input ? input.threadId : undefined;
    const market = input.identity.market?.country_code;
    
    const metadata: Record<string, unknown> = {
      intent,
      channel: input.channel,
      locale,
    };
    
    if (market) metadata.market = market;
    if (threadId) metadata.thread_id = threadId;
    
    emitServerSiteEvent(this.siteEvents, 'assistant.message.classified', metadata);
  }

  /**
   * Classify user intent from tools used and message content.
   * Priority order: explicit tool use > message content heuristics > other.
   */
  private classifyIntent(
    messages: AssistantChatInput['messages'],
    toolsUsed: Set<string>
  ): AssistantIntent {
    const latest = [...messages].reverse().find((m) => m.role === 'user');
    const text = (latest?.content || '').toLowerCase();
    const rentalTool = ['search_rentals', 'get_rental_listing_details', 'quote_rental'].some((name) =>
      toolsUsed.has(name)
    );
    if (rentalTool && toolsUsed.has('search_catalog')) return 'mixed';
    if (toolsUsed.has('get_rental_listing_details') || toolsUsed.has('quote_rental')) return 'question';
    if (toolsUsed.has('search_rentals')) return 'rent';
    if (toolsUsed.has('search_restaurants')) return 'food';
    
    if (toolsUsed.has('search_catalog')) {
      if (/\b(available|availability|disponible|stock|en stock)\b/i.test(text)) {
        return 'availability';
      }
      return 'buy';
    }
    if (toolsUsed.has('get_reorder_options')) return 'reorder';
    if (toolsUsed.has('get_order_status') || toolsUsed.has('get_my_recent_orders')) {
      return 'track';
    }
    if (toolsUsed.has('request_human_support')) return 'support';

    if (/\b(reorder|recommander|re-order|again|encore)\b/i.test(text)) {
      return 'reorder';
    }
    if (/\b(rent|rental|louer|location)\b/i.test(text)) return 'rent';
    if (/\b(buy|purchase|acheter|vendre|order|commande|prix|price|cost|co[uû]t)\b/i.test(text)) {
      return 'buy';
    }
    if (/\b(available|availability|disponible|stock|en stock)\b/i.test(text)) {
      return 'availability';
    }
    if (/\b(track|tracking|where|o[uù]|delivery|livraison|order|commande|status|statut)\b/i.test(text)) {
      return 'track';
    }
    if (/\b(help|aide|support|assist|problem|probl[eè]me)\b/i.test(text)) {
      return 'support';
    }
    
    return 'other';
  }

  private async injectKnowledgeIfNeeded(
    input: Omit<AssistantChatInput, 'locale'>,
    locale: AssistantLocale,
    messages: Message[],
    usedKnowledge: boolean
  ): Promise<boolean> {
    if (usedKnowledge) return false;
    const latest = [...input.messages].reverse().find((m) => m.role === 'user');
    const text = latest?.content || '';
    if (!needsKnowledgeGrounding(text)) return false;
    const catalogTool = this.catalogToolFor(text);
    // Only scope by country named in the message — not WhatsApp/app identity —
    // so broad questions ("Which markets?") return the full catalog.
    const country = this.inferCountryCode(text);
    const catalog = await this.tools.executeTool({
      name: catalogTool,
      input: country ? { country_code: country } : {},
      identity: input.identity,
      locale,
    });
    this.logger.warn(`Assistant grounded via ${catalogTool} (model skipped tools)`);
    messages.push({
      role: 'user',
      content: [{ text: this.groundingNudge(catalogTool, catalog.content) }],
    });
    return true;
  }

  private catalogToolFor(text: string): string {
    return this.knowledgeTopicFor(text) === 'payments'
      ? 'list_supported_payment_systems'
      : 'list_supported_country_states';
  }

  private groundingNudge(source: string, content: string): string {
    return `Authoritative Rendasua data (${source}):\n${content}\nAnswer only from this text. If a country is not listed as configured/active, say Rendasua is not available there yet. Do not invent payment methods.`;
  }

  private knowledgeTopicFor(text: string): 'markets' | 'payments' {
    if (
      /\b(pix|stripe|mobile\s*money|momo|airtel|moov|mtn|orange|card|carte|paiement|payment)\b/i.test(
        text
      )
    ) {
      return 'payments';
    }
    return 'markets';
  }

  private inferCountryCode(text: string): string | null {
    if (/\b(brazil|br[eé]sil)\b/i.test(text)) return 'BR';
    if (/\b(canada)\b/i.test(text)) return 'CA';
    if (/\b(gabon)\b/i.test(text)) return 'GA';
    if (/\b(cameroon|cameroun)\b/i.test(text)) return 'CM';
    if (
      /\b(united\s*states|u\.s\.a\.|usa|états?-unis|etats?-unis)\b/i.test(text)
    ) {
      return 'US';
    }
    return null;
  }

  private guestPersonalReply(
    input: Omit<AssistantChatInput, 'locale'>,
    locale: AssistantLocale
  ): AssistantReply | null {
    if (input.identity.userId) return null;
    const text = latestUserText(input.messages);
    if (!guestAsksForPersonalData(text)) return null;
    return {
      reply: GUEST_SIGN_IN[locale],
      handoff: false,
      locale,
      silent: false,
      cards: input.channel === 'app' ? [signInCard()] : undefined,
    };
  }

  private async injectStaticKnowledge(
    input: Omit<AssistantChatInput, 'locale'>,
    locale: AssistantLocale,
    messages: Message[]
  ): Promise<boolean> {
    const topic = staticKnowledgeTopic(latestUserText(input.messages));
    if (!topic) return false;
    const section = await this.tools.executeTool({
      name: 'get_knowledge',
      input: { topic },
      identity: input.identity,
      locale,
    });
    messages.push({
      role: 'user',
      content: [{ text: `Authoritative Rendasua copy (${topic}):\n${section.content}\nAnswer only from this text.` }],
    });
    return true;
  }

  private async injectAdminHeadcount(
    input: Omit<AssistantChatInput, 'locale'>,
    locale: AssistantLocale,
    messages: Message[]
  ): Promise<boolean> {
    if (!input.identity.canAccessPlatformStats) return false;
    if (!asksPlatformHeadcount(latestUserText(input.messages))) return false;
    const stats = await this.tools.executeTool({
      name: 'get_admin_growth_summary',
      input: { period: 'all_time' },
      identity: input.identity,
      locale,
    });
    if (stats.handoff || !stats.content.includes('currentTotals')) return false;
    this.logger.warn('Assistant grounded via get_admin_growth_summary (model skipped tools)');
    messages.push({ role: 'user', content: [{ text: adminHeadcountNudge(stats.content) }] });
    return true;
  }

  /**
   * The model sometimes answers a "je cherche X" turn without calling search_catalog
   * or search_rentals, so no cards can be attached. Run the search once and let the
   * model answer again from its result.
   */
  private async injectSearchIfSkipped(
    input: Omit<AssistantChatInput, 'locale'>,
    locale: AssistantLocale,
    messages: Message[],
    turn: AssistantRentalTurn,
    toolsUsed: ReadonlySet<string>,
    toolConfig: ToolConfiguration
  ): Promise<(AssistantToolResult & { name: string }) | null> {
    if (input.channel !== 'app') return null;
    const available = new Set(listedToolNames(toolConfig.tools || []));
    const name = skippedSearchTool(latestUserText(input.messages), toolsUsed, available);
    if (!name) return null;
    const userText = latestUserText(input.messages);
    const result = await this.tools.executeTool({
      name,
      input: { query: broaderCatalogTerms(userText)[0] || userText },
      identity: input.identity,
      locale,
      turn,
    });
    this.logger.warn(`Assistant grounded via ${name} (model skipped the search)`);
    messages.push({ role: 'user', content: [{ text: skippedSearchNudge(name, result) }] });
    return { ...result, name };
  }

  private stoppedReply(
    signal: AbortSignal | undefined,
    locale: AssistantLocale
  ): AssistantReply | null {
    if (!signal?.aborted) return null;
    return { reply: '', handoff: false, locale, silent: true };
  }

  private async executeTools(
    uses: Array<{
      toolUseId: string;
      name: string;
      input: Record<string, unknown>;
    }>,
    input: Omit<AssistantChatInput, 'locale'>,
    locale: AssistantLocale,
    turn: AssistantRentalTurn,
    signal?: AbortSignal
  ): Promise<{
    content: ContentBlock[];
    handoff: boolean;
    usedKnowledge: boolean;
    usedStaticKnowledge: boolean;
    cards: AssistantCard[];
    rental?: AssistantRentalMeta;
    listMeta?: AssistantListMeta;
  }> {
    const content: ContentBlock[] = [];
    const cards: AssistantCard[] = [];
    let handoff = false;
    let usedKnowledge = false;
    let usedStaticKnowledge = false;
    let rental: AssistantRentalMeta | undefined;
    let listMeta: AssistantListMeta | undefined;
    for (const use of uses) {
      if (signal?.aborted) break;
      const result = await this.tools.executeTool({
        name: use.name,
        input: use.input,
        identity: input.identity,
        locale,
        turn,
      });
      if (result.rental) rental = mergeRentalMeta(rental, result.rental);
      if (result.listMeta) listMeta = result.listMeta;
      if (this.tools.isMarketCatalogTool(use.name)) usedKnowledge = true;
      if (use.name === 'get_knowledge') usedStaticKnowledge = true;
      handoff ||= !!result.handoff;
      cards.push(...(result.cards || []));
      content.push({
        toolResult: {
          toolUseId: use.toolUseId,
          content: [{ text: cardNote(result.content, result.cards, input.channel, use.name) }],
          status: 'success',
        },
      });
    }
    return {
      content,
      handoff,
      usedKnowledge,
      usedStaticKnowledge,
      cards,
      rental,
      listMeta,
    };
  }

  private toMessages(
    history: AssistantChatInput['messages'],
    configuredLimit?: number
  ): Message[] {
    const messages: Message[] = [];
    const limit = Math.max(1, configuredLimit || 10);
    for (const item of history.slice(-limit)) {
      const text = item.content.trim();
      if (!text) continue;
      const role = item.role === 'assistant' ? 'assistant' : 'user';
      const previous = messages[messages.length - 1];
      if (previous?.role === role) previous.content?.push({ text });
      else messages.push({ role, content: [{ text }] });
    }
    if (!messages.length) {
      messages.push({ role: 'user', content: [{ text: 'Hello' }] });
    }
    if (messages[0].role !== 'user') {
      messages.unshift({ role: 'user', content: [{ text: 'Hello' }] });
    }
    return messages;
  }

  private systemPrompt(
    input: Omit<AssistantChatInput, 'locale'>,
    locale: AssistantLocale,
    hasShoppingTools: boolean
  ): string {
    const name = input.identity.firstName
      ? `Address the customer naturally as ${input.identity.firstName}.`
      : 'Do not invent a customer name.';
    
    const market = input.identity.market;
    const marketContext = market
      ? `The customer is in ${market.country_code}${market.state ? ` (${market.state})` : ''}. Never ask which country they are in.`
      : 'The customer market is unknown.';
    
    const shoppingGuidance = hasShoppingTools
      ? `When the customer expresses buy or availability intent ("I want to buy...", "Do you have...", "Show me..."), call search_catalog (clarify the product if vague). Only call list_supported_country_states for explicit coverage questions ("which countries do you serve?"). IMPORTANT: Never claim or guess stock availability unless search_catalog explicitly returned availability data for that specific product. If availability is not in the tool result, do not mention stock status.`
      : market
      ? `When the customer expresses buy or availability intent, clarify what they want to buy, then guide them to search in the app. Never ask which country they are in — you already know.`
      : `When the customer expresses buy or availability intent and you don't know their market, ask which country they are in so you can help them find products.`;
    
    const channelRules =
      input.channel === 'whatsapp'
        ? `WhatsApp channel rules:
Answer only from tool results and knowledge topics (company, markets, payments, delivery, pickup, support, seller_faq, registration, services_overview, exports, agent_faq, rentals, shopping_food; plus the customer's orders/profile when those tools are provided). Never invent information.
Questions from a seller or restaurant about joining, commission, payouts, delivery, or signup are in scope. Call get_knowledge with seller_faq (or registration for general signup). Do not answer them with ${NO_REPLY_TOKEN}.
Registration on WhatsApp: ask whether they use iPhone, Android, or the website before sharing one primary App Store / Play Store / web link.
Do not offer rental search tools or claim you can browse rentals on WhatsApp — rentals stay off on this channel; point them to the app or website and use get_knowledge topic rentals for rental process copy.
If the latest user message is not a Rendasua customer inquiry (automated business replies, away messages, order receipts, thanks/ok, off-topic), or you cannot ground an answer in tools/knowledge, reply with exactly ${NO_REPLY_TOKEN} and nothing else.
Do not greet, acknowledge automated messages, or promise a callback on WhatsApp.
Do not call request_human_support for automated or non-inquiry text. Call it only for a real customer question you cannot answer; after that tool, still reply with exactly ${NO_REPLY_TOKEN} on WhatsApp (no customer-facing handoff copy).`
        : `In-app channel rules:
If no answer is available, request human support and say we will get back shortly.
For app errors, bugs, or payment failures, request human support and say the technical team will investigate.
Registration on web/in-app: prefer App Store vs Play Store from any device hints in the conversation (iPhone → App Store, Android → Play Store). If unclear, share both store links and website signup from the registration topic.`;
    return `You are Rendasua's professional customer assistant. ${name}
${marketContext}
Mirror the customer's language; the current language is ${locale}.
Use tools for company facts and private account data. Never invent information.
${audienceRules(input.identity)}
When they ask what Rendasua offers, call get_knowledge with topic what_we_offer. When they ask how to contact Rendasua, call get_knowledge with topic support_contact.
When they ask how to register, sign up, join, or download the app, call get_knowledge with topic registration (ask persona if unclear).
When they ask what services you offer (shop, restaurant, rentals, export/import, social ads), call get_knowledge with topic services_overview.
When they ask how exports work, export orders, bon de commande, proforma, invoice, or CAD wire, call get_knowledge with topic exports.
When they ask how renting works, what a rental is, or the rental process, call get_knowledge with topic rentals (on WhatsApp explain process only — no rental search tools).
When they ask how shopping or food ordering works, or Shop vs Food, call get_knowledge with topic shopping_food.
When they ask about becoming a delivery agent, advantages of being an agent, agent benefits, agent earnings, agent commission, or referral/network earn, call get_knowledge with topic agent_faq and always include https://www.rendasua.com/become-a-delivery-agent in the reply.
${sellerReplyRules()}
${adminStatsRules(input.identity)}
Use get_my_purchase_credits for store credits and get_my_wallet for balance. Use search_rentals and search_restaurants when those tools are available.
When search_rentals includes latest_card_end_at, use card_window.say exactly when it is set and keep the asked dates. Do not write card_window.suggestion_note. The app shows it above the suggestion chip. Do not say the cards' dates work. date_chips are the only suggestions. Do not add today, tomorrow, or this weekend unless that chip is listed. Do not say inspected rental. Do not offer an end after latest_card_end_at.
Do not place orders, take payment, cancel, claim a delivery, or withdraw money. Tell them where to do that in the app.
If tool results include app cards, write one short sentence and do not list names, prices, order numbers, dates, or statuses. On WhatsApp, include names and prices.
${shoppingGuidance}
Before answering about countries, markets, coverage, regions/states, or payment methods/rails (including short follow-ups like "and Brazil?"), you MUST call list_supported_country_states and/or list_supported_payment_systems. Answer only from those tool results. Use get_knowledge for process copy (pay-at-delivery, pickup, support, exports, registration, rentals, shopping_food), not as the sole source of live country lists. For shopping guidance, lead with Cameroon, Gabon, and Canada unless tools show another active shopping market; other countries may be export-open — use exports / markets knowledge carefully and never invent coverage.
${market && !hasShoppingTools ? `NEVER ask the customer which country they are in or list ISO country codes when they express buy intent. You already know they are in ${market.country_code}.` : ''}
If a country is not returned as configured/active, say we are not available there yet. Never invent local payment methods (for example Pix) or claim Groupe BT presence equals Rendasua availability.
When the customer asks about their orders, recent purchases, deliveries, or a specific order number, call get_my_recent_orders or get_order_status (only available when those tools are provided). When they express reorder intent ("order again", "reorder", "my previous order"), call get_reorder_options (clients only) to show their recent completed orders with reorder links.
${channelRules}
Be concise and never expose internal tools or implementation details.
Never include chain-of-thought, scratchpads, or tags such as <thinking>, <reasoning>, or similar metadata in the reply — output only the customer-facing message.`;
  }

  private resolveLocale(
    input: Omit<AssistantChatInput, 'locale'>,
    hint?: AssistantLocale | null
  ): AssistantLocale {
    const latest = [...input.messages]
      .reverse()
      .find((item) => item.role === 'user');
    return this.detectLocaleFromText(
      latest?.content || '',
      hint || input.identity.preferredLanguage
    );
  }

  private isTechnicalIssue(input: Omit<AssistantChatInput, 'locale'>): boolean {
    const text = input.messages.at(-1)?.content || '';
    return /\b(bug|error|erreur|crash|plantage|technical|technique|not working|ne fonctionne pas|payment failed|paiement échoué)\b/i.test(
      text
    );
  }

  private finalize(
    text: string,
    handoff: boolean,
    channel: AssistantChatInput['channel'],
    locale: AssistantLocale,
    cards: AssistantCard[],
    rental?: AssistantRentalMeta,
    rentalIntent = false,
    listMeta?: AssistantListMeta,
    toolsUsed: ReadonlySet<string> = new Set()
  ): AssistantReply {
    const beside = replyBesideCards(text, channel, cards, locale);
    const rentalCardCount = cards.filter((card) => card.kind === 'rental' || card.rental).length;
    const counted = alignRentalReply(beside, rentalCardCount, locale, rental, rentalIntent);
    const honest = this.withoutEmptyCardClaim(counted, channel, locale, cards, rental, toolsUsed);
    const cleaned = sanitizeAssistantReply(honest);
    if (!cleaned || this.isNoReplyToken(cleaned)) {
      if (channel === 'whatsapp') {
        return { reply: '', handoff, locale, silent: true };
      }
      return this.fallback(channel, locale, false, handoff, cards, listMeta);
    }
    return {
      reply: this.cap(cleaned, channel),
      handoff,
      locale,
      silent: false,
      cards: channel === 'app' && cards.length ? cards : undefined,
      rental: channel === 'app' ? rental : undefined,
      listMeta: channel === 'app' ? listMeta : undefined,
    };
  }

  /**
   * The app only shows cards the tools returned. When none came back, a reply that
   * says it found items or points at "attached cards" is false, so say so plainly.
   */
  private withoutEmptyCardClaim(
    text: string,
    channel: AssistantChatInput['channel'],
    locale: AssistantLocale,
    cards: AssistantCard[],
    rental: AssistantRentalMeta | undefined,
    toolsUsed: ReadonlySet<string>
  ): string {
    if (channel !== 'app' || cards.length || !text.trim()) return text;
    if (rental?.status && rental.status !== 'ok' && rental.status !== 'needs_dates') return text;
    if (!claimsItemsWithoutCards(text, toolsUsed)) return text;
    this.logger.warn(
      `Assistant reply claimed items with no cards attached (tools: ${[...toolsUsed].join(',') || 'none'}); replaced with could-not-find copy`
    );
    return couldNotFindReply(locale);
  }

  private isNoReplyToken(text: string): boolean {
    return text.trim().toUpperCase() === NO_REPLY_TOKEN;
  }

  private fallback(
    channel: AssistantChatInput['channel'],
    locale: AssistantLocale,
    isTechnical: boolean,
    handoff = true,
    cards: AssistantCard[] = [],
    listMeta?: AssistantListMeta
  ): AssistantReply {
    if (channel === 'whatsapp') {
      return { reply: '', handoff, locale, silent: true };
    }
    const text = isTechnical
      ? TECHNICAL_FAILURE[locale]
      : GET_BACK_SHORTLY[locale];
    return {
      reply: this.cap(text, channel),
      handoff: true,
      locale,
      silent: false,
      cards: cards.length ? cards : undefined,
      listMeta,
    };
  }

  private cap(text: string, channel: AssistantChatInput['channel']): string {
    if (channel !== 'whatsapp') return text;
    const max =
      this.config.get('assistant.whatsappMaxReplyChars', { infer: true }) || 900;
    return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
  }
}

const GUEST_SIGN_IN: Record<AssistantLocale, string> = {
  en: 'Sign in to see your orders, credits, addresses, and the rest of your account. I can still help with what Rendasua offers, how to pay, and what you can buy or rent.',
  fr: 'Connectez-vous pour voir vos commandes, crédits, adresses et le reste de votre compte. Je peux quand même expliquer ce que Rendasua propose, comment payer, et ce que vous pouvez acheter ou louer.',
};

function alignRentalReply(
  text: string,
  rentalCardCount: number,
  locale: AssistantLocale,
  rental: AssistantRentalMeta | undefined,
  rentalIntent: boolean
): string {
  const rentalCards = rentalCardCount > 0;
  const sanitized = sanitizeRentalModelText(text, { rentalCards, rentalGrounded: rentalIntent, rentalIntent });
  if (!rental && !rentalCards) return sanitized;
  return alignRentalCountClaim(sanitized, rentalCardCount, locale);
}

function latestUserText(messages: AssistantChatInput['messages']): string {
  return [...messages].reverse().find((item) => item.role === 'user')?.content || '';
}

function sellerReplyRules(): string {
  return `When they ask about selling, a restaurant, merchant commission / our commission rates, merchant payouts, or signing up a store, call get_knowledge with topic seller_faq and always include https://www.rendasua.com/for-business for live plan rates.
For enterprise onboarding (what documents / steps you need from a larger merchant), use seller_faq or registration: first name, last name, email; sign contract; add products; mobile money if in Africa or Stripe bank account for payouts.
Reply in their language. If they write in French, stay in French. Use both languages only when their language is unknown.
Keep a seller answer to 3 to 5 sentences.
When they ask how they get paid, explain why the customer pays Rendasua first, using seller_faq.
If they sell home-cooked meals or a weekly menu, confirm that this fits, using seller_faq.`;
}

function audienceRules(identity: AssistantChatInput['identity']): string {
  if (!identity.userId) {
    return 'This person is signed out. Do not invent orders, credits, addresses, earnings, or a name.';
  }
  if (identity.accountType === 'delegate') {
    return 'This person is a location delegate. Do not list orders. Tell them to open Delegate orders in the app.';
  }
  const persona = identity.accountType || 'account';
  const adminBits = [
    identity.canAccessPlatformStats ? 'platform admin analytics tools' : '',
    identity.canAccessUsersRead ? 'admin user directory search' : '',
  ].filter(Boolean);
  const admin = adminBits.length
    ? ` They also have ${adminBits.join(' and ')}.`
    : '';
  return `Active persona: ${persona}.${admin} Use only the tools registered for this session.`;
}

function adminStatsRules(identity: AssistantChatInput['identity']): string {
  const parts: string[] = [];
  if (identity.canAccessPlatformStats) {
    parts.push(`Platform admin analytics (only when these tools are registered):
When they ask how many merchants, businesses, sellers, stores, clients, or agents we have (headcount / totals), call get_admin_growth_summary with period all_time and report currentTotals (businesses = merchants/sellers/stores). Never say those counts are unavailable and never request human support for them when the tool returns data.
When they ask how many new ones in a recent period, call get_admin_growth_summary (period last_7_days / last_30_days / last_90_days / all_time; optional country_code).
When they ask which agent has the most referrals or most deliveries, call get_admin_top_agents (metric business_referrals or deliveries).
When they ask about order volume, completion/cancellation, GMV, payouts, or top stores, call get_admin_platform_metrics.
Use get_admin_markets when they need a country filter list. Answer only from tool results — never invent counts.`);
  }
  if (identity.canAccessUsersRead) {
    parts.push(`Admin user directory (only when list_admin_users is registered):
When they ask for recent users, or to find/search users by name, email, or phone, call list_admin_users (optional query, page, limit, account_type).
Always mention showing page size of total when hasMore is true, and suggest asking for the next page or a higher limit. Do not invent users — answer only from tool results. Prefer the in-app user cards for identity; keep the reply short.`);
  }
  return parts.join('\n');
}

function adminHeadcountNudge(content: string): string {
  return (
    `Authoritative platform headcount (get_admin_growth_summary):\n${content}\n` +
    'Answer only from currentTotals (businesses = merchants/sellers/stores). ' +
    'Do not say the count is unavailable when currentTotals is present. Do not request human support for this.'
  );
}

function mergeRentalMeta(prev: AssistantRentalMeta | undefined, next: AssistantRentalMeta): AssistantRentalMeta {
  if (!prev || next.dateIssue !== 'card_window') return next;
  return {
    ...prev,
    ...next,
    refs: next.refs ?? prev.refs,
    chips: next.chips ?? prev.chips,
    showAllHref: next.showAllHref ?? prev.showAllHref,
    showAllCount: next.showAllCount ?? prev.showAllCount,
    footnote: next.footnote ?? prev.footnote,
  };
}

function rentalTurn(input: Omit<AssistantChatInput, 'locale'>): AssistantRentalTurn {
  const latest = [...input.messages].reverse().find((item) => item.role === 'user');
  return {
    userText: latest?.content || '',
    channel: input.channel,
    rentalDates: input.rentalDates,
    rentalRefs: { ...(input.rentalRefs || {}) },
  };
}

const SEARCH_TOOLS = new Set(['search_catalog', 'search_rentals', 'search_restaurants']);

function cardNote(
  content: string,
  cards: AssistantCard[] | undefined,
  channel: AssistantChatInput['channel'],
  toolName?: string
): string {
  if (!cards?.length) {
    if (!toolName || !SEARCH_TOOLS.has(toolName) || channel === 'whatsapp') return content;
    return `No app cards are attached to this result. Do not say you found items and do not mention attached cards.\n${content}`;
  }
  if (cards.some((card) => card.rental)) {
    return `App rental cards are attached (${cards.length}). Do not repeat prices. Mentioning the dates once is fine.\n${content}`;
  }
  if (channel === 'whatsapp') {
    return `Include each name and price in the reply. There are no tappable cards on WhatsApp.\n${content}`;
  }
  return `App cards are attached (${cards.length}). Write one short sentence. Do not list names, prices, order numbers, dates, or statuses.`;
}

const LIST_LINE = /^\s*(?:[-*•+]|\d+[.)])\s+/;

const CARD_INTRO: Record<AssistantLocale, string> = {
  en: 'Here is what I found.',
  fr: "Voici ce que j'ai trouvé.",
};

function replyBesideCards(
  text: string,
  channel: AssistantChatInput['channel'],
  cards: AssistantCard[],
  locale: AssistantLocale
): string {
  if (channel === 'whatsapp' || !cards.length) return text;
  const kept = text.split('\n').filter((line) => !LIST_LINE.test(line)).join('\n').trim();
  if (kept) return kept.replace(/\n{3,}/g, '\n\n');
  if (!text.trim()) return text;
  return CARD_INTRO[locale];
}

function looksFrench(text: string): boolean {
  return (
    /[àâçéèêëîïôùûüÿœæ]/i.test(text) ||
    /\b(bonjour|merci|où|livraison|paiement|retrait|aide)\b/i.test(text)
  );
}

function looksEnglish(text: string): boolean {
  return /\b(hello|hi|thanks|please|where|delivery|payment|pickup|help)\b/i.test(
    text
  );
}
