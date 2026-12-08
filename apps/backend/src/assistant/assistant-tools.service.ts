import { Injectable, Logger, Optional } from '@nestjs/common';
import type { Tool, ToolConfiguration } from '@aws-sdk/client-bedrock-runtime';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import {
  InventoryItemsService,
  type InventorySearchSuggestion,
} from '../inventory-items/inventory-items.service';
import { AppConfigService } from '../app-config/app-config.service';
import { GeoScopeService } from '../rbac/geo-scope.service';
import { AssistantMarketsCatalogService } from './assistant-markets-catalog.service';
import {
  getKnowledgeSection,
  KNOWLEDGE_TOPICS,
  type KnowledgeTopic,
} from './knowledge';
import { formatPrice } from './assistant-cards';
import { broaderCatalogTerms } from './assistant-catalog-query';
import { AssistantAccountToolsService } from './assistant-account-tools.service';
import { AssistantAdminToolsService } from './assistant-admin-tools.service';
import { AssistantAgentToolsService } from './assistant-agent-tools.service';
import { AssistantBusinessToolsService } from './assistant-business-tools.service';
import { AssistantClientToolsService } from './assistant-client-tools.service';
import { AssistantRentalService, type AssistantRentalTurn } from './assistant-rental.service';
import { assertModelCannotCreateRentalRequests, listedToolNames } from './assistant-rental-guard';
import type {
  AssistantCard,
  AssistantIdentity,
  AssistantLocale,
  AssistantToolResult,
} from './assistant.types';

export type { AssistantToolResult };

interface ToolRequest {
  name: string;
  input: Record<string, unknown>;
  identity: AssistantIdentity;
  locale?: AssistantLocale;
  turn?: AssistantRentalTurn;
}

/** Live config tools that satisfy market/payment grounding (not static KB copy). */
const MARKET_CATALOG_TOOLS = new Set([
  'list_supported_country_states',
  'list_supported_payment_systems',
]);

@Injectable()
export class AssistantToolsService {
  private readonly logger = new Logger(AssistantToolsService.name);

  private readonly accountTools: AssistantAccountToolsService;
  private readonly clientTools: AssistantClientToolsService;
  private readonly agentTools: AssistantAgentToolsService;
  private readonly businessTools: AssistantBusinessToolsService;
  private readonly adminTools: AssistantAdminToolsService;

  constructor(
    hasura: HasuraSystemService,
    private readonly marketsCatalog: AssistantMarketsCatalogService,
    private readonly inventoryItems: InventoryItemsService,
    private readonly appConfig: AppConfigService,
    geo: GeoScopeService,
    @Optional() private readonly rentals?: AssistantRentalService
  ) {
    this.accountTools = new AssistantAccountToolsService(hasura);
    this.clientTools = new AssistantClientToolsService(hasura);
    this.agentTools = new AssistantAgentToolsService(hasura);
    this.businessTools = new AssistantBusinessToolsService(hasura);
    this.adminTools = new AssistantAdminToolsService(hasura, geo);
  }

  async getToolConfig(
    identity: AssistantIdentity,
    channel: 'app' | 'whatsapp' = 'app'
  ): Promise<ToolConfiguration> {
    const tools = [
      this.knowledgeTool(),
      this.countryStatesTool(),
      this.paymentSystemsTool(),
      this.humanSupportTool(),
    ];
    
    const country = identity.market?.country_code;
    const shoppingEnabled = await this.isShoppingEnabled(country);
    if (shoppingEnabled) {
      tools.push(this.searchCatalogTool());
    }
    const rentalsOn = await this.rentalsEnabled(country, channel);
    if (rentalsOn && this.rentals) tools.push(...this.rentals.toolSpecs());
    tools.push(...this.clientTools.publicTools({ omitRentals: rentalsOn }));
    if (identity.userId && identity.accountType !== 'delegate') {
      tools.push(...this.accountTools.tools(identity));
      tools.push(...this.clientTools.tools(identity));
      tools.push(...this.agentTools.tools(identity));
      tools.push(...this.businessTools.tools(identity));
      tools.push(...this.adminTools.tools(identity));
    }
    assertModelCannotCreateRentalRequests(listedToolNames(tools));
    return { tools };
  }

  buildToolConfig(
    identity: AssistantIdentity,
    channel: 'app' | 'whatsapp' = 'app'
  ): Promise<ToolConfiguration> {
    return this.getToolConfig(identity, channel);
  }

  private async rentalsEnabled(countryCode?: string, channel: 'app' | 'whatsapp' = 'app'): Promise<boolean> {
    if (channel === 'whatsapp' || !this.rentals) return false;
    return this.rentals.enabled(countryCode);
  }

  private async useRentalV2(request: ToolRequest): Promise<boolean> {
    if (!this.rentals?.handles(request.name)) return false;
    if (request.name !== 'search_rentals') return request.turn?.channel !== 'whatsapp';
    return this.rentalsEnabled(request.identity.market?.country_code, request.turn?.channel || 'app');
  }

  private async isShoppingEnabled(countryCode?: string): Promise<boolean> {
    try {
      const flags = await this.appConfig.getClientFlags(countryCode);
      return flags.assistant_shopping_v1 === true;
    } catch (error: any) {
      this.logger.warn(`Failed to check shopping flag: ${error.message}`);
      return false;
    }
  }

  isMarketCatalogTool(name: string): boolean {
    return MARKET_CATALOG_TOOLS.has(name);
  }

  async executeTool(
    name: string,
    input: Record<string, unknown>,
    identity: AssistantIdentity
  ): Promise<AssistantToolResult>;
  async executeTool(request: ToolRequest): Promise<AssistantToolResult>;
  async executeTool(
    nameOrRequest: string | ToolRequest,
    input: Record<string, unknown> = {},
    identity?: AssistantIdentity
  ): Promise<AssistantToolResult> {
    const request = this.normalizeRequest(nameOrRequest, input, identity);
    try {
      return await this.runTool(request);
    } catch (error: any) {
      this.logger.warn(`Assistant tool ${request.name} failed: ${error.message}`);
      return { content: 'The requested information is unavailable.', handoff: true };
    }
  }

  private normalizeRequest(
    nameOrRequest: string | ToolRequest,
    input: Record<string, unknown>,
    identity?: AssistantIdentity
  ): ToolRequest {
    if (typeof nameOrRequest !== 'string') return nameOrRequest;
    if (!identity) throw new Error('Assistant identity is required');
    return {
      name: nameOrRequest,
      input,
      identity,
      locale: identity.preferredLanguage || 'en',
    };
  }

  private async runTool(request: ToolRequest): Promise<AssistantToolResult> {
    if (request.name === 'get_knowledge') return this.getKnowledge(request);
    if (request.name === 'list_supported_country_states') {
      return this.listCountryStates(request);
    }
    if (request.name === 'list_supported_payment_systems') {
      return this.listPaymentSystems(request);
    }
    if (request.name === 'search_catalog') return this.searchCatalog(request);
    if (await this.useRentalV2(request)) return this.rentals!.run(request);
    if (request.name === 'request_human_support') return this.handoff(request);
    if (this.clientTools.handles(request.name)) return this.clientTools.run(request);
    if (!request.identity.userId) return { content: 'Authentication is required.' };
    if (this.adminTools.handles(request.name)) {
      return this.adminTools.run(request.name, request.input, request.identity);
    }
    if (this.accountTools.handles(request.name)) {
      return this.accountTools.run(request.name, request.identity, request.locale || 'en');
    }
    if (this.agentTools.handles(request.name)) {
      return this.agentTools.run(request.name, request.identity);
    }
    if (this.businessTools.handles(request.name)) {
      return this.businessTools.run(request.name, request.identity);
    }
    return { content: `Unknown tool: ${request.name}`, handoff: true };
  }

  private async listCountryStates(
    request: ToolRequest
  ): Promise<AssistantToolResult> {
    const country = this.resolveOptionalCountry(request);
    return { content: await this.marketsCatalog.listCountryStates(country) };
  }

  private async listPaymentSystems(
    request: ToolRequest
  ): Promise<AssistantToolResult> {
    const country = this.resolveOptionalCountry(request);
    return { content: await this.marketsCatalog.listPaymentSystems(country) };
  }

  /** Only explicit tool input — omit to list all countries. */
  private resolveOptionalCountry(request: ToolRequest): string | null {
    if (typeof request.input.country_code === 'string') {
      return request.input.country_code;
    }
    if (typeof request.input.country === 'string') {
      return request.input.country;
    }
    return null;
  }

  private getKnowledge(request: ToolRequest): AssistantToolResult {
    const topic = String(request.input.topic || '') as KnowledgeTopic;
    if (!KNOWLEDGE_TOPICS.includes(topic)) {
      return { content: 'Unknown knowledge topic.', handoff: true };
    }
    return {
      content: getKnowledgeSection({
        topic,
        locale: request.locale === 'fr' ? 'fr' : 'en',
        country:
          (typeof request.input.country === 'string' && request.input.country) ||
          request.identity.country,
      }),
    };
  }

  private handoff(request: ToolRequest): AssistantToolResult {
    const technical = request.input.issue_type === 'technical';
    const guidance = technical
      ? 'Handoff recorded for the technical team. On WhatsApp reply with exactly [[NO_REPLY]]. In-app, tell the customer the technical team will investigate and get back shortly.'
      : 'Handoff recorded. On WhatsApp reply with exactly [[NO_REPLY]]. In-app, say we will get back shortly.';
    return { content: guidance, handoff: true };
  }

  private async searchCatalog(
    request: ToolRequest
  ): Promise<AssistantToolResult> {
    const query = String(request.input.query || request.input.q || '').trim();
    if (!query || query.length < 2) {
      return {
        content: 'Please provide a search query with at least 2 characters.',
      };
    }

    const market = request.identity.market;
    if (!market?.country_code) {
      return {
        content: 'Market information is required to search the catalog.',
      };
    }

    try {
      const found = await this.catalogMatches(query, market.country_code);
      const products = found.suggestions
        .filter((s: { kind: string }) => s.kind === 'product')
        .slice(0, 8) as CatalogProductSuggestion[];
      const categories = found.suggestions
        .filter((s: { kind: string }) => s.kind === 'category')
        .slice(0, 3) as Array<{ kind: 'category'; value: string }>;

      if (!products.length) {
        return { content: noCatalogProducts(query, market.country_code, found.tried, categories) };
      }

      const formatted = [];
      if (found.term !== query) {
        formatted.push(
          `No exact match for "${query}". These products match the broader search "${found.term}".`
        );
      }
      formatted.push('**Products:**');
      for (const p of products) {
        // Emit relative path for in-app navigation
        const itemLink = `/items/${p.inventoryId}`;
        const price = p.price && p.currency ? ` - ${p.price} ${p.currency}` : '';
        const availability = p.available === false ? ' (currently unavailable)' : '';
        formatted.push(`- [${p.title}](${itemLink})${price}${availability}`);
      }

      if (categories.length > 0) {
        formatted.push('\n**Categories:**');
        for (const c of categories) {
          // Emit relative path for in-app navigation
          const catLink = `/items?search=${encodeURIComponent(c.value)}`;
          formatted.push(`- [${c.value}](${catLink})`);
        }
      }

      const searchLink = `/items?search=${encodeURIComponent(found.term)}`;
      formatted.push(`\n[View all results for "${found.term}"](${searchLink})`);

      return { content: formatted.join('\n'), cards: catalogItemCards(products) };
    } catch (error: any) {
      this.logger.error(`Catalog search failed: ${error.message}`, error.stack);
      return {
        content: 'Unable to search the catalog at this time. Please try again.',
      };
    }
  }

  /**
   * Suggestions for the query, then for broader terms (fewer words, FR/EN
   * synonyms) until one returns a product. The suggestions list always starts
   * with the query itself as a `term` row, so "no results" means no product row.
   */
  private async catalogMatches(
    query: string,
    country: string
  ): Promise<{ suggestions: InventorySearchSuggestion[]; term: string; tried: string[] }> {
    const tried: string[] = [];
    let first: InventorySearchSuggestion[] = [];
    for (const term of [query, ...broaderCatalogTerms(query)]) {
      tried.push(term);
      const suggestions = await this.inventoryItems.getInventorySearchSuggestions({
        q: term,
        country_code: country,
        is_active: true,
        include_unavailable: false,
      });
      if (tried.length === 1) first = suggestions;
      if (suggestions.some((s: { kind: string }) => s.kind === 'product')) {
        return { suggestions, term, tried };
      }
    }
    return { suggestions: first, term: query, tried };
  }

  private searchCatalogTool(): Tool {
    return {
      toolSpec: {
        name: 'search_catalog',
        description:
          'Search the product catalog for items available in the customer\'s market. Returns products with links, prices, and categories. Use when the customer expresses buy or availability intent. Always clarify the product if vague.',
        inputSchema: {
          json: {
            type: 'object',
            properties: {
              query: {
                type: 'string',
                description: 'Product search query (name, category, brand, etc.)',
              },
            },
            required: ['query'],
          },
        },
      },
    };
  }

  private knowledgeTool(): Tool {
    return {
      toolSpec: {
        name: 'get_knowledge',
        description:
          'Get curated copy. Use registration for how to sign up (client/business/agent + device), services_overview for the services menu (shop, restaurant, rentals, export/import, social ads), rentals for how renting works, shopping_food for how local shopping and food orders work (Shop vs Food vs Exports), exports for the full PO→proforma→invoice→wire path, agent_faq for delivery agents and referral network earn, what_we_offer for what Rendasua is, support_contact for how to reach us, seller_faq for restaurants and sellers (commission, payouts, enterprise onboarding, offices), and the other topics for payments, delivery, pickup, and reels. For live country lists and payment rails, prefer list_supported_country_states and list_supported_payment_systems.',
        inputSchema: {
          json: {
            type: 'object',
            properties: {
              topic: { type: 'string', enum: [...KNOWLEDGE_TOPICS] },
              country: { type: 'string' },
            },
            required: ['topic'],
          },
        },
      },
    };
  }

  private countryStatesTool(): Tool {
    return {
      toolSpec: {
        name: 'list_supported_country_states',
        description:
          'Query live supported_country_states (active/coming_soon). Use for country coverage, regions/states, delivery flags. Optional country_code (ISO-2). If omitted, returns all configured countries.',
        inputSchema: {
          json: {
            type: 'object',
            properties: {
              country_code: {
                type: 'string',
                description: 'ISO-2 country code, e.g. CM, GA, CA, BR',
              },
            },
          },
        },
      },
    };
  }

  private paymentSystemsTool(): Tool {
    return {
      toolSpec: {
        name: 'list_supported_payment_systems',
        description:
          'Query live supported_payment_systems (active). Use for payment methods/rails by country. Optional country_code (ISO-2). Never invent methods not returned.',
        inputSchema: {
          json: {
            type: 'object',
            properties: {
              country_code: {
                type: 'string',
                description: 'ISO-2 country code, e.g. CM, GA, CA, BR',
              },
            },
          },
        },
      },
    };
  }

  private humanSupportTool(): Tool {
    return {
      toolSpec: {
        name: 'request_human_support',
        description:
          'Escalate a real customer question that tools/knowledge cannot answer, or a technical/app failure. Do not call for automated messages, acknowledgements, or non-inquiries.',
        inputSchema: {
          json: {
            type: 'object',
            properties: {
              reason: { type: 'string' },
              issue_type: {
                type: 'string',
                enum: ['technical', 'no_answer', 'other'],
              },
            },
            required: ['reason', 'issue_type'],
          },
        },
      },
    };
  }

}

function catalogItemCards(
  products: Array<{
    inventoryId: string;
    title: string;
    imageUrl?: string | null;
    price: number;
    currency: string;
  }>
): AssistantCard[] {
  return products.slice(0, 6).map((product) => ({
    kind: 'item',
    id: product.inventoryId,
    title: product.title,
    imageUrl: product.imageUrl || null,
    priceLabel: formatPrice(product.price, product.currency),
    href: `/items/${product.inventoryId}`,
  }));
}

type CatalogProductSuggestion = {
  kind: 'product';
  inventoryId: string;
  title: string;
  imageUrl?: string | null;
  price: number;
  currency: string;
  available?: boolean;
};

const NO_CARDS_RULE =
  'No app cards are attached for this search. Do not say you found items and do not tell the customer to check attached cards.';

function noCatalogProducts(
  query: string,
  country: string,
  tried: string[],
  categories: Array<{ value: string }>
): string {
  const also = tried.filter((term) => term !== query);
  const lines = [
    `No products found for "${query}" in ${country}.` +
      (also.length ? ` Broader searches (${also.map((t) => `"${t}"`).join(', ')}) found no products either.` : ''),
    NO_CARDS_RULE,
  ];
  if (categories.length) {
    lines.push(`Related categories: ${categories.map((c) => c.value).join(', ')}.`);
  }
  lines.push('Tell the customer you could not find this item, and offer to search for something else.');
  return lines.join('\n');
}
