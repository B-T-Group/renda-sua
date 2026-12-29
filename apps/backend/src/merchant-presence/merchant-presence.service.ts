import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { isUuid } from '../common/uuid.util';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { MerchantActivity, setMerchantActivitySink } from './merchant-activity';
import {
  READ_MERCHANT_PRESENCE,
  READ_MERCHANT_PRESENCE_VISIBILITY,
  SET_MERCHANT_PRESENCE_VISIBILITY,
  TOUCH_MERCHANT_PRESENCE,
} from './merchant-presence.queries';
import {
  MerchantPresence,
  MerchantPresenceRow,
  NO_PRESENCE,
  PRESENCE_DELAY_NOTE_DAYS_KEY,
  PRESENCE_WRITE_INTERVAL_MS,
  StorePresenceFields,
  activePresenceOnly,
  computePresence,
  resolveDelayNoteDays,
} from './merchant-presence.util';

const MAX_TRACKED_SCOPES = 10_000;
/** Presence is decorative: a slow lookup must not hold up a page or checkout. */
export const PRESENCE_READ_TIMEOUT_MS = 800;

export interface PresenceTarget {
  businessId: string | null | undefined;
  locationId: string | null | undefined;
  timezone?: string | null;
}

@Injectable()
export class MerchantPresenceService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MerchantPresenceService.name);
  private readonly lastWrite = new Map<string, number>();

  constructor(private readonly hasura: HasuraSystemService) {}

  onModuleInit(): void {
    setMerchantActivitySink((activity) => this.record(activity));
  }

  onModuleDestroy(): void {
    setMerchantActivitySink(null);
  }

  /** Fire-and-forget, at most one write per scope per minute. */
  record({ businessId, locationId }: MerchantActivity): void {
    const scopeId = locationId || businessId;
    if (!isUuid(businessId) || !isUuid(scopeId)) return;
    const now = Date.now();
    const previous = this.lastWrite.get(scopeId);
    if (previous !== undefined && now - previous < PRESENCE_WRITE_INTERVAL_MS) return;
    this.lastWrite.delete(scopeId);
    if (this.lastWrite.size >= MAX_TRACKED_SCOPES) {
      const oldest = this.lastWrite.keys().next().value;
      if (oldest !== undefined) this.lastWrite.delete(oldest);
    }
    this.lastWrite.set(scopeId, now);
    Promise.resolve()
      .then(() =>
        this.hasura.executeMutation(TOUCH_MERCHANT_PRESENCE, {
          scopeId,
          businessId,
          locationId: locationId || null,
          cutoff: new Date(now - PRESENCE_WRITE_INTERVAL_MS).toISOString(),
        })
      )
      .catch((error) =>
        this.logger.warn(`Presence write failed: ${(error as Error)?.message}`)
      );
  }

  /** One batched, best-effort lookup. Any failure yields no presence. */
  async forStores(
    targets: PresenceTarget[],
    options: { withDelayNote?: boolean } = {}
  ): Promise<StorePresenceFields[]> {
    const scopeIds = new Set<string>();
    for (const t of targets) {
      if (!isUuid(t.businessId)) continue;
      scopeIds.add(t.businessId);
      if (isUuid(t.locationId)) scopeIds.add(t.locationId);
    }
    if (!scopeIds.size) return targets.map(() => ({ ...NO_PRESENCE }));
    let timer: NodeJS.Timeout | undefined;
    try {
      const res = await Promise.race([
        this.hasura.executeQuery<{
          merchant_presence?: MerchantPresenceRow[];
          application_configurations?: Array<{ number_value: number | string | null }>;
        }>(READ_MERCHANT_PRESENCE, {
          scopeIds: [...scopeIds],
          configKey: PRESENCE_DELAY_NOTE_DAYS_KEY,
          withConfig: options.withDelayNote !== false,
        }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('timeout')), PRESENCE_READ_TIMEOUT_MS);
        }),
      ]);
      const rows = res?.merchant_presence ?? [];
      const delayNoteDays = resolveDelayNoteDays(
        res?.application_configurations?.[0]?.number_value
      );
      const now = Date.now();
      return targets.map((t) =>
        t.businessId
          ? computePresence({
              rows,
              businessId: t.businessId,
              locationId: t.locationId,
              now,
              timezone: t.timezone,
              delayNoteDays,
            })
          : { ...NO_PRESENCE }
      );
    } catch (error) {
      this.logger.warn(`Presence read failed: ${(error as Error)?.message}`);
      return targets.map(() => ({ ...NO_PRESENCE }));
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async forStore(target: PresenceTarget): Promise<StorePresenceFields> {
    const [fields] = await this.forStores([target]);
    return fields;
  }

  async forItem(target: PresenceTarget): Promise<MerchantPresence | null> {
    const [fields] = await this.forStores([target], { withDelayNote: false });
    return activePresenceOnly(fields.presence);
  }

  /** Adds the delay note flag to checkout groups. Never adds a blocker. */
  async withCheckoutDelayNotes<
    R extends {
      blocking_errors?: unknown[] | null;
      groups?: Array<{
        business_id: string;
        business_location_id?: string | null;
        may_delay_confirmation?: boolean;
      }> | null;
    }
  >(response: R): Promise<R> {
    const groups = response?.groups;
    if (!groups?.length || response.blocking_errors?.length) return response;
    const fields = await this.forStores(
      groups.map((g) => ({ businessId: g.business_id, locationId: g.business_location_id }))
    );
    return {
      ...response,
      groups: groups.map((g, i) => ({
        ...g,
        may_delay_confirmation: fields[i].may_delay_confirmation,
      })),
    };
  }

  /** Null when unknown, so the client hides the switch instead of guessing. */
  async isVisible(businessId: string): Promise<boolean | null> {
    try {
      const res = await this.hasura.executeQuery<{
        merchant_presence_by_pk: { hidden: boolean } | null;
      }>(READ_MERCHANT_PRESENCE_VISIBILITY, { businessId });
      return res?.merchant_presence_by_pk?.hidden !== true;
    } catch (error) {
      this.logger.warn(`Presence visibility read failed: ${(error as Error)?.message}`);
      return null;
    }
  }

  async setVisible(businessId: string, visible: boolean): Promise<boolean> {
    const res = await this.hasura.executeMutation<{
      insert_merchant_presence_one: { hidden: boolean } | null;
    }>(SET_MERCHANT_PRESENCE_VISIBILITY, { businessId, hidden: !visible });
    this.lastWrite.delete(businessId);
    return res?.insert_merchant_presence_one?.hidden !== true;
  }
}
