import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { DeepLinkService } from '../notifications/deep-link.service';
import { NotificationOrchestrator } from '../notifications/orchestration/notification-orchestrator.service';
import {
  WHATSAPP_TEMPLATE_KEYS,
  bountyAppPath,
  bountyLocale,
  isCampaignOpen,
  rejectedCopy,
  renderPushCopy,
  settledCopy,
  updateGateCopy,
  whatsappVariables,
  type BountyPersona,
  type CampaignRow,
} from './referral-bounty.policy';
import { GET_CAMPAIGN, PENDING_AUDIENCE } from './referral-bounty.sql';

const BATCH = 100;
const CONCURRENCY = 5;

export interface ReferrerProfile {
  user_id: string;
  first_name: string | null;
  preferred_language: string | null;
  persona: BountyPersona;
  code: string | null;
  country_code: string | null;
}

type Copy = { title: string; body: string };

@Injectable()
export class ReferralBountyNotifier {
  private readonly logger = new Logger(ReferralBountyNotifier.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly orchestrator: NotificationOrchestrator,
    private readonly links: DeepLinkService
  ) {}

  /** Resumable: each recipient is claimed in the ledger before anything is sent. */
  async announce(campaignId: string, maxBatches = 20): Promise<number> {
    let sent = 0;
    for (let i = 0; i < maxBatches; i++) {
      const [c] = await this.db.query<CampaignRow>(GET_CAMPAIGN, [campaignId]);
      if (!c || c.announced_at || !isCampaignOpen(c, new Date())) return sent;
      const batch = await this.db.query<ReferrerProfile>(PENDING_AUDIENCE, [c.country_code, c.personas, c.id, BATCH]);
      if (!batch.length) {
        await this.db.query(
          'UPDATE public.referral_bounty_campaigns SET announced_at = now(), updated_at = now() WHERE id = $1',
          [c.id]
        );
        return sent;
      }
      for (let j = 0; j < batch.length; j += CONCURRENCY) {
        const done = await Promise.all(batch.slice(j, j + CONCURRENCY).map((r) => this.announceTo(c, r)));
        sent += done.filter(Boolean).length;
      }
    }
    return sent;
  }

  private async announceTo(c: CampaignRow, r: ReferrerProfile): Promise<boolean> {
    const claimed = await this.db.query(
      `INSERT INTO public.referral_bounty_notifications (campaign_id, user_id, persona)
       VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING user_id`,
      [c.id, r.user_id, r.persona]
    );
    if (!claimed.length) return false;
    const locale = bountyLocale(r.preferred_language);
    let push = 'failed';
    let whatsapp = c.whatsapp_enabled ? 'failed' : 'off';
    try {
      const key = `referral-bounty:${c.id}:${r.user_id}:launch`;
      const copy = renderPushCopy(c, locale, r.persona);
      const data = await this.inbox(c, r.user_id, r.persona, copy, 'REFERRAL_BOUNTY_LAUNCHED', key);
      const result = await this.orchestrator.notify({
        type: 'referral_bounty.launched',
        category: 'actionable',
        preferenceCategory: 'marketplace',
        recipientUserId: r.user_id,
        locale,
        dedupeKey: key,
        entityType: 'referral_bounty_campaign',
        entityId: c.id,
        channels: {
          push: { ...copy, data },
          ...(c.whatsapp_enabled && r.code
            ? {
                whatsapp: {
                  templateKey: WHATSAPP_TEMPLATE_KEYS[r.persona],
                  variables: whatsappVariables(c, locale, r.first_name, r.code),
                  ctaUrl: this.link(c.id, r.persona).universal,
                },
              }
            : {}),
        },
      });
      const status = (ch: string) => result.attempts.find((a) => a.channel === ch)?.status ?? 'skipped';
      push = status('push');
      if (c.whatsapp_enabled) whatsapp = status('whatsapp');
    } catch (error: any) {
      this.logger.warn(`Referral bounty announcement failed for ${r.user_id}: ${error?.message ?? error}`);
    }
    await this.db.query(
      `UPDATE public.referral_bounty_notifications SET push_status = $3, whatsapp_status = $4, updated_at = now()
       WHERE campaign_id = $1 AND user_id = $2`,
      [c.id, r.user_id, push, whatsapp]
    );
    return true;
  }

  async notifySettled(params: {
    bountyId: string;
    campaignId: string;
    userId: string;
    persona: BountyPersona;
    businessId: string;
    outcome: 'paid' | 'wallet';
    amount: number;
    currency: string;
  }): Promise<void> {
    try {
      const [c] = await this.db.query<CampaignRow>(GET_CAMPAIGN, [params.campaignId]);
      const [row] = await this.db.query<{ lang: string | null; name: string }>(
        `SELECT u.preferred_language AS lang, b.name FROM public.users u, public.businesses b
         WHERE u.id = $1 AND b.id = $2`,
        [params.userId, params.businessId]
      );
      if (!c || !row) return;
      const locale = bountyLocale(row.lang);
      const copy = settledCopy(params.outcome, params.amount, params.currency, row.name, locale);
      const key = `referral-bounty:${params.bountyId}:settled`;
      const data = await this.inbox(c, params.userId, params.persona, copy, 'REFERRAL_BOUNTY_PAID', key, false);
      await this.orchestrator.notify({
        type: 'referral_bounty.settled',
        category: 'actionable',
        preferenceCategory: 'order_updates',
        recipientUserId: params.userId,
        locale,
        dedupeKey: key,
        entityType: 'referral_bounty_campaign',
        entityId: c.id,
        channels: { push: { ...copy, data } },
      });
    } catch (error: any) {
      this.logger.warn(`Referral bounty notice failed for ${params.bountyId}: ${error?.message ?? error}`);
    }
  }

  /** Only the referrer hears about a rejection, never the referred business. */
  async notifyRejected(params: {
    campaign: CampaignRow;
    userId: string;
    persona: BountyPersona;
    businessId: string;
    businessName: string;
    language: string | null;
    codes: readonly string[];
    note: string | null;
  }): Promise<void> {
    const c = params.campaign;
    try {
      const locale = bountyLocale(params.language);
      const copy = rejectedCopy(params.businessName, params.codes, params.note, locale);
      const key = `referral-bounty:${c.id}:${params.businessId}:rejected`;
      const data = await this.inbox(c, params.userId, params.persona, copy, 'REFERRAL_BOUNTY_REJECTED', key, false);
      await this.orchestrator.notify({
        type: 'referral_bounty.rejected',
        category: 'actionable',
        preferenceCategory: 'order_updates',
        recipientUserId: params.userId,
        locale,
        dedupeKey: key,
        entityType: 'referral_bounty_campaign',
        entityId: c.id,
        channels: { push: { ...copy, data } },
      });
    } catch (error: any) {
      this.logger.warn(`Referral bounty rejection notice failed for ${params.businessId}: ${error?.message ?? error}`);
    }
  }

  private link(campaignId: string, persona: BountyPersona) {
    const path = bountyAppPath(campaignId, persona);
    return this.links.custom(path, `/app/${path}`);
  }

  /**
   * Rides the admin-broadcast envelope. App versions without the steps screen
   * show it as a dismissible "update the app" sheet; current versions see
   * referralBountyPath and open the steps screen instead.
   */
  private async inbox(
    c: CampaignRow,
    userId: string,
    persona: BountyPersona,
    copy: Copy,
    messageType: string,
    key: string,
    gate = true
  ): Promise<Record<string, unknown>> {
    const path = bountyAppPath(c.id, persona);
    const action = gate ? 'app_upgrade' : 'generic';
    const en = gate ? updateGateCopy(c, 'en') : copy;
    const fr = gate ? updateGateCopy(c, 'fr') : copy;
    const payload = {
      action_type: action,
      campaign_id: c.id,
      title: copy.title,
      title_en: en.title,
      body_en: en.body,
      title_fr: fr.title,
      body_fr: fr.body,
      referral_bounty_path: path,
    };
    const [msg] = await this.db.query<{ id: string }>(
      `INSERT INTO public.user_messages
         (user_id, entity_type, entity_id, message, message_type, message_payload, is_immutable, notice_idempotency_key)
       VALUES ($1, 'admin_broadcast', $2, $3, $4, $5::jsonb, true, $6)
       ON CONFLICT (notice_idempotency_key) DO UPDATE SET notice_idempotency_key = EXCLUDED.notice_idempotency_key
       RETURNING id`,
      [userId, c.id, `${copy.title}\n\n${copy.body}`, messageType, JSON.stringify(payload), key]
    );
    return {
      type: 'admin_broadcast',
      campaignId: c.id,
      messageId: msg.id,
      actionType: action,
      titleEn: en.title,
      bodyEn: en.body,
      titleFr: fr.title,
      bodyFr: fr.body,
      referralBountyPath: path,
      url: this.link(c.id, persona).path,
    };
  }
}
