import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BedrockLunaService } from '../ai/bedrock-luna.service';
import type { Configuration } from '../config/configuration';
import { isUuid } from '../common/uuid.util';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { BOOST_COPY_SYSTEM_PROMPT, BOOST_POLICY_SYSTEM_PROMPT } from './boost-ai.prompts';
import {
  type BoostCopyVariant,
  type BoostInventoryRow,
  type BoostMediaPick,
  pickBoostMedia,
  ruleBasedPolicyIssues,
  sanitizeVariant,
  templateVariant,
} from './boost-ai.util';

/** Boost statuses where the business may (re)generate or edit creatives. */
const EDITABLE_STATUSES = ['draft', 'pending_payment', 'rejected'];
const INVENTORY_SCAN = 40;

const BOOST_CONTEXT_GQL = `
  query BoostAiContext($id: uuid!) {
    business_boosts_by_pk(id: $id) {
      id status business_id business_location_id languages custom_text website_url contact_phone
      business { name }
      business_location { id name is_restaurant cuisine_label address { city country } }
    }
  }
`;

// idx_business_inventory_location (business_location_id); bounded by limit.
const LOCATION_ITEMS_GQL = `
  query BoostLocationItems($locationId: uuid!, $limit: Int!) {
    business_inventory(
      where: { business_location_id: { _eq: $locationId }, is_active: { _eq: true }, item: { item_images: {} } }
      order_by: [{ updated_at: desc }]
      limit: $limit
    ) {
      id computed_available_quantity
      item {
        name is_cooked_food stripe_tax_code_id
        item_sub_category { name item_category { name } }
        item_images(order_by: { display_order: asc }, limit: 1) { image_url display_url is_ai_cleaned }
      }
    }
  }
`;

const REPLACE_CREATIVES_GQL = `
  mutation ReplaceBoostCreatives($boostId: uuid!, $objects: [business_boost_creatives_insert_input!]!) {
    delete_business_boost_creatives(where: { boost_id: { _eq: $boostId }, meta_creative_id: { _is_null: true } }) { affected_rows }
    insert_business_boost_creatives(objects: $objects) {
      returning { id format language headline primary_text description call_to_action media source is_selected policy_status }
    }
  }
`;

// idx_business_boost_creatives_boost (boost_id, created_at).
const CREATIVES_GQL = `
  query BoostCreatives($boostId: uuid!) {
    business_boost_creatives(where: { boost_id: { _eq: $boostId } }, order_by: [{ created_at: asc }]) {
      id boost_id format language headline primary_text description call_to_action media source is_selected policy_status policy_check
    }
  }
`;

const UPDATE_CREATIVE_GQL = `
  mutation UpdateBoostCreative($id: uuid!, $set: business_boost_creatives_set_input!) {
    update_business_boost_creatives_by_pk(pk_columns: { id: $id }, _set: $set) {
      id format language headline primary_text description call_to_action media source is_selected policy_status
    }
  }
`;

export interface PolicyResult {
  status: 'passed' | 'flagged';
  issues: string[];
  reason: string;
  model?: string;
}

/**
 * AI copy, photo choice and policy pre-check for boosts. Alcohol items and alcohol words are
 * never used. Falls back to template copy when the AI is unavailable, so a boost never blocks
 * on Bedrock; the policy check then relies on the deterministic rules and ops review.
 */
@Injectable()
export class BoostAiService {
  private readonly logger = new Logger(BoostAiService.name);

  constructor(
    private readonly hasura: HasuraSystemService,
    private readonly bedrock: BedrockLunaService,
    private readonly config: ConfigService<Configuration>
  ) {}

  async generateCreatives(businessId: string, boostId: string) {
    const boost = await this.loadOwnedBoost(businessId, boostId);
    if (!EDITABLE_STATUSES.includes(boost.status)) {
      throw new BadRequestException('Creatives can only change before the boost is paid, or after a rejection');
    }
    const origin = this.config.get('publicWebAppUrl', { infer: true }) || 'https://rendasua.com';
    const items = await this.hasura.executeQuery<{ business_inventory: BoostInventoryRow[] }>(LOCATION_ITEMS_GQL, {
      locationId: boost.business_location_id,
      limit: INVENTORY_SCAN,
    });
    const media = pickBoostMedia(items?.business_inventory ?? [], {
      origin,
      isRestaurant: boost.business_location?.is_restaurant,
    });
    if (media.length === 0) throw new BadRequestException('Add item photos before boosting this store');

    const businessName = (boost.business?.name || boost.business_location?.name || 'Business').trim();
    const languages = ((boost.languages?.length ? boost.languages : ['fr', 'en']) as Array<'fr' | 'en'>).slice(0, 2);
    const variants = await this.writeCopy({
      businessName,
      languages,
      items: media.map((m) => m.item_name),
      city: boost.business_location?.address?.city ?? null,
      cuisine: boost.business_location?.cuisine_label ?? null,
      customText: boost.custom_text,
      website: boost.website_url,
      phone: boost.contact_phone,
    });

    const objects = [];
    for (const v of variants) {
      const formats: Array<{ format: 'image' | 'carousel'; media: BoostMediaPick[] }> = [{ format: 'image', media: media.slice(0, 1) }];
      if (media.length >= 2) formats.push({ format: 'carousel', media: media.slice(0, 5) });
      for (const f of formats) {
        const policy = await this.policyCheck({ ...v, businessName, media: f.media });
        objects.push({
          boost_id: boost.id,
          format: f.format,
          language: v.language,
          headline: v.headline,
          primary_text: v.primary_text,
          description: v.description,
          call_to_action: 'ORDER_NOW',
          media: f.media,
          source: 'ai',
          // Default pick per language: carousel when there are 2+ photos.
          is_selected: f.format === (media.length >= 2 ? 'carousel' : 'image'),
          policy_status: policy.status,
          policy_check: policy,
        });
      }
    }
    const res = await this.hasura.executeMutation<{ insert_business_boost_creatives: { returning: unknown[] } }>(
      REPLACE_CREATIVES_GQL,
      { boostId: boost.id, objects }
    );
    return res.insert_business_boost_creatives.returning;
  }

  async listCreatives(businessId: string, boostId: string) {
    await this.loadOwnedBoost(businessId, boostId);
    const res = await this.hasura.executeQuery<{ business_boost_creatives: Array<Record<string, unknown>> }>(CREATIVES_GQL, { boostId });
    // policy_check details stay internal; the business sees policy_status.
    return (res?.business_boost_creatives ?? []).map(({ policy_check: _p, ...rest }) => rest);
  }

  /** Business edits text and/or picks the creative; edited text is re-checked. */
  async updateCreative(
    businessId: string,
    boostId: string,
    creativeId: string,
    patch: { headline?: string; primaryText?: string; description?: string; isSelected?: boolean }
  ) {
    const boost = await this.loadOwnedBoost(businessId, boostId);
    if (!EDITABLE_STATUSES.includes(boost.status)) throw new BadRequestException('This boost can no longer be edited');
    const res = await this.hasura.executeQuery<{ business_boost_creatives: Array<any> }>(CREATIVES_GQL, { boostId });
    const creative = (res?.business_boost_creatives ?? []).find((c) => c.id === creativeId);
    if (!creative) throw new NotFoundException('Creative not found');
    const businessName = (boost.business?.name || 'Business').trim();
    const set: Record<string, unknown> = {};
    if (patch.headline !== undefined || patch.primaryText !== undefined || patch.description !== undefined) {
      const v = sanitizeVariant(
        {
          headline: patch.headline ?? creative.headline,
          primary_text: patch.primaryText ?? creative.primary_text,
          description: patch.description ?? creative.description,
        },
        creative.language,
        businessName
      );
      const policy = await this.policyCheck({ ...v, businessName, media: creative.media ?? [] });
      Object.assign(set, {
        headline: v.headline,
        primary_text: v.primary_text,
        description: v.description,
        source: 'business',
        policy_status: policy.status,
        policy_check: policy,
      });
    }
    if (patch.isSelected !== undefined) set.is_selected = patch.isSelected;
    if (Object.keys(set).length === 0) return creative;
    const out = await this.hasura.executeMutation<{ update_business_boost_creatives_by_pk: unknown }>(UPDATE_CREATIVE_GQL, { id: creativeId, set });
    return out.update_business_boost_creatives_by_pk;
  }

  async writeCopy(input: {
    businessName: string;
    languages: Array<'fr' | 'en'>;
    items: string[];
    city?: string | null;
    cuisine?: string | null;
    customText?: string | null;
    website?: string | null;
    phone?: string | null;
  }): Promise<BoostCopyVariant[]> {
    let parsed: Array<Partial<BoostCopyVariant>> = [];
    try {
      const result = await this.bedrock.complete({
        messages: [
          { role: 'system', content: BOOST_COPY_SYSTEM_PROMPT },
          {
            role: 'user',
            content: JSON.stringify({
              business: input.businessName,
              languages: input.languages,
              items: input.items.slice(0, 5),
              city: input.city ?? undefined,
              cuisine: input.cuisine ?? undefined,
              business_message: input.customText ?? undefined,
              website: input.website ?? undefined,
              contact_phone: input.phone ?? undefined,
            }),
          },
        ],
        maxTokens: 700,
        temperature: 0.6,
        jsonObject: true,
        timeoutMs: 45000,
      });
      const json = JSON.parse(result.text) as { variants?: Array<Partial<BoostCopyVariant>> };
      parsed = Array.isArray(json.variants) ? json.variants : [];
    } catch (error) {
      this.logger.warn(`Boost copy AI failed, using template: ${(error as Error).message}`);
    }
    return input.languages.map((language) => {
      const v = parsed.find((p) => p.language === language);
      return v
        ? sanitizeVariant(v, language, input.businessName)
        : sanitizeVariant(templateVariant(language, input.businessName, input.items), language, input.businessName);
    });
  }

  /** Rules first (always), then the AI check with the photos. Any issue → flagged for ops. */
  async policyCheck(input: BoostCopyVariant & { businessName: string; media: BoostMediaPick[] }): Promise<PolicyResult> {
    const text = [input.headline, input.primary_text, input.description].filter(Boolean).join('\n');
    const issues = ruleBasedPolicyIssues(text, input.businessName);
    let reason = issues.length ? 'Rule check found issues' : 'Rule check passed';
    let model: string | undefined;
    try {
      const content: Array<{ type: string; text?: string; image_url?: object }> = [
        { type: 'text', text: `Business: ${input.businessName}\nItems: ${input.media.map((m) => m.item_name).join(', ')}\nAd text:\n${text}` },
        ...input.media.slice(0, 3).map((m) => ({ type: 'image_url', image_url: { url: m.image_url, detail: 'low' } })),
      ];
      const result = await this.bedrock.complete({
        messages: [
          { role: 'system', content: BOOST_POLICY_SYSTEM_PROMPT },
          { role: 'user', content: content as never },
        ],
        maxTokens: 300,
        temperature: 0,
        jsonObject: true,
        timeoutMs: 45000,
      });
      model = result.model;
      const json = JSON.parse(result.text) as { decision?: string; issues?: unknown[]; reason?: string };
      if (json.decision !== 'pass') issues.push(...(json.issues ?? ['ai_flagged']).map(String));
      reason = String(json.reason || reason);
    } catch (error) {
      // AI down: rules only, and ops still reviews every boost before Meta.
      issues.push('ai_check_unavailable');
      reason = `AI check unavailable: ${(error as Error).message}`.slice(0, 300);
    }
    const blocking = issues.filter((i) => i !== 'ai_check_unavailable');
    return { status: blocking.length ? 'flagged' : 'passed', issues, reason, ...(model ? { model } : {}) };
  }

  private async loadOwnedBoost(businessId: string, boostId: string) {
    if (!isUuid(boostId)) throw new NotFoundException('Boost not found');
    const res = await this.hasura.executeQuery<{ business_boosts_by_pk: any }>(BOOST_CONTEXT_GQL, { id: boostId });
    const boost = res?.business_boosts_by_pk;
    if (!boost) throw new NotFoundException('Boost not found');
    if (boost.business_id !== businessId) throw new ForbiddenException('Not your boost');
    return boost as {
      id: string;
      status: string;
      business_id: string;
      business_location_id: string;
      languages: string[] | null;
      custom_text: string | null;
      website_url: string | null;
      contact_phone: string | null;
      business: { name: string } | null;
      business_location: { id: string; name: string; is_restaurant: boolean | null; cuisine_label: string | null; address: { city?: string | null } | null } | null;
    };
  }
}
