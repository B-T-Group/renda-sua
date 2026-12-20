import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Configuration } from '../config/configuration';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { DeepLinkService } from './deep-link.service';
import { NotificationsService } from './notifications.service';
import { buildBoostApprovedPush, buildBoostGiftedPush } from './boost-push.messages';

export const BOOST_APPROVED_EVENT = 'boost.approved';
export const BOOST_GIFTED_EVENT = 'boost.gifted';
/** Push data.type values, so the apps can route a tap to the boost detail screen. */
export const BOOST_APPROVED_PUSH_TYPE = 'boost_approved';
export const BOOST_GIFTED_PUSH_TYPE = 'boost_gifted';

type BoostNoticeKind = 'approved' | 'gifted';

interface BoostNoticeRow {
  id: string;
  business_id: string;
  created_by_user_id: string | null;
  business: {
    user_id: string | null;
    user?: { preferred_language?: string | null } | null;
  } | null;
}

// Primary-key lookup; the owner and language come through businesses.user_id -> users.
const BOOST_NOTICE_GQL = `
  query BoostForMerchantNotice($id: uuid!) {
    business_boosts_by_pk(id: $id) {
      id business_id created_by_user_id
      business { user_id user { preferred_language } }
    }
  }
`;

// One in-app row per boost and event: the unique notice_idempotency_key makes repeats a no-op.
const INSERT_BOOST_NOTICE_GQL = `
  mutation InsertBoostMerchantNotice($object: user_messages_insert_input!) {
    insert_user_messages_one(
      object: $object
      on_conflict: { constraint: user_messages_notice_idempotency_key_key, update_columns: [] }
    ) { id }
  }
`;

/**
 * Business notices for boost ads (Samuel, 2026-12-20): when a boost is approved and starts
 * delivering, and when a superuser creates a boost for a business (a gift from Rendasua).
 * Each writes one in-app row (user_messages, entity_type business) and sends a push to the
 * business owner in their language. Both carry the boost id and the boost detail path so a tap
 * opens that boost. Never throws: a notification failure never fails a boost sync or payment.
 */
@Injectable()
export class BoostMerchantNotifyService {
  private readonly logger = new Logger(BoostMerchantNotifyService.name);

  constructor(
    private readonly hasura: HasuraSystemService,
    private readonly notifications: NotificationsService,
    private readonly deepLinks: DeepLinkService,
    private readonly config: ConfigService<Configuration>
  ) {}

  /** The boost became active (approved by Meta and delivering). Once per boost. */
  async notifyApproved(boostId: string): Promise<void> {
    await this.send(boostId, 'approved');
  }

  /**
   * A boost just got paid. When a superuser created it for another business, tell that business
   * Rendasua gifted them the promotion. Boosts a business created for itself send nothing.
   */
  async notifyGiftedIfCreatedBySuperuser(boostId: string): Promise<void> {
    await this.send(boostId, 'gifted');
  }

  private async send(boostId: string, kind: BoostNoticeKind): Promise<void> {
    const event = kind === 'approved' ? BOOST_APPROVED_EVENT : BOOST_GIFTED_EVENT;
    try {
      const boost = await this.loadBoost(boostId);
      const ownerId = boost?.business?.user_id ?? null;
      if (!boost || !ownerId) return;
      if (kind === 'gifted') {
        // Gift = created by someone other than the business owner (only a superuser can do that).
        if (!boost.created_by_user_id || boost.created_by_user_id === ownerId) return;
      }
      const webPath = '/business/boosts/' + boost.id;
      const links = this.deepLinks.custom('business/boosts/' + boost.id, webPath);
      const build = kind === 'approved' ? buildBoostApprovedPush : buildBoostGiftedPush;
      const { title, body } = build({ preferredLanguage: boost.business?.user?.preferred_language });
      const payload = {
        path: links.path,
        url: links.path,
        appUrl: links.app,
        event,
        type: kind === 'approved' ? BOOST_APPROVED_PUSH_TYPE : BOOST_GIFTED_PUSH_TYPE,
        persona: 'business',
        boostId: boost.id,
        businessId: boost.business_id,
        screen: 'BusinessBoostDetail',
      };
      const inserted = await this.hasura.executeMutation<{ insert_user_messages_one: { id: string } | null }>(
        INSERT_BOOST_NOTICE_GQL,
        {
          object: {
            user_id: ownerId,
            entity_type: 'business',
            entity_id: boost.business_id,
            message_type: 'SYSTEM',
            message: title + '. ' + body,
            message_payload: payload,
            notice_idempotency_key: event + ':' + boost.id,
          },
        }
      );
      // Null = the row already existed (repeat sync, replayed callback, resume after approval).
      if (!inserted?.insert_user_messages_one?.id) return;
      if (!this.config.get('push')?.enabled) return;
      await this.notifications.sendBoostMerchantPush({ userId: ownerId, title, body, data: payload });
    } catch (error: unknown) {
      this.logger.warn(
        'Boost merchant notify failed (' + event + ', boost ' + boostId + '): ' +
          (error instanceof Error ? error.message : String(error))
      );
    }
  }

  private async loadBoost(boostId: string): Promise<BoostNoticeRow | null> {
    const res = await this.hasura.executeQuery<{ business_boosts_by_pk: BoostNoticeRow | null }>(BOOST_NOTICE_GQL, {
      id: boostId,
    });
    return res?.business_boosts_by_pk ?? null;
  }
}
