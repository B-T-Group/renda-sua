import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import {
  buildBuyerReliabilitySummary,
  BuyerCashStanding,
  BuyerReliabilitySummary,
  CASH_AT_PICKUP_FORGIVENESS_COMPLETED_COUNT,
  CASH_AT_PICKUP_PAYMENT_METHOD,
  CASH_AT_PICKUP_STRIKE_WINDOW_DAYS,
  CASH_PICKUP_NOSHOW_GRACE_MINUTES_FOOD_KEY,
  CASH_PICKUP_NOSHOW_GRACE_MINUTES_RETAIL_KEY,
  CASH_PICKUP_STALE_EXPIRE_HOURS_KEY,
  CashPickupNoshowClock,
  CashStrikePenaltyLevel,
  computeStrikeCooldownUntil,
  DEFAULT_CASH_PICKUP_STALE_EXPIRE_HOURS,
  evaluateBuyerCashStanding,
  evaluateCashPickupNoshowClock,
  isOrderFoodOrRestaurantForCashGrace,
  isWithinDisputeWindow,
  penaltyForStrikeCount,
  resolveCashPickupGraceMinutes,
} from './cash-at-pickup.util';
import { CASH_AT_DELIVERY_PAYMENT_METHOD } from './cash-at-delivery.util';
import { normalizeFeeCountryCode } from './fee-percent.util';

export interface RecordedCashStrikeResult {
  strikeId: string;
  strikes90d: number;
  penalty: CashStrikePenaltyLevel;
  cooldownUntil: string | null;
}

@Injectable()
export class CashAtPickupService {
  private readonly logger = new Logger(CashAtPickupService.name);

  constructor(private readonly hasuraSystemService: HasuraSystemService) {}

  private ninetyDayCutoffIso(now = new Date()): string {
    return new Date(
      now.getTime() - CASH_AT_PICKUP_STRIKE_WINDOW_DAYS * 24 * 60 * 60 * 1000
    ).toISOString();
  }

  /**
   * Single batched indexed query for buyer Cash at Pickup standing:
   * - Active uncleared strikes in the rolling 90-day window
   * - Open Cash at Pickup orders count (cap = 2)
   * - Completed Cash at Pickup orders count
   */
  async getBuyerCashStanding(params: {
    userId: string;
    clientId: string;
    now?: Date;
  }): Promise<BuyerCashStanding> {
    const now = params.now ?? new Date();
    const cutoff = this.ninetyDayCutoffIso(now);

    const query = `
      query GetBuyerCashStanding(
        $userId: uuid!
        $clientId: uuid!
        $cutoff: timestamptz!
        $paymentMethods: [String!]!
      ) {
        client_cash_pickup_strikes(
          where: {
            user_id: { _eq: $userId }
            cleared_at: { _is_null: true }
            created_at: { _gte: $cutoff }
          }
          order_by: { created_at: desc }
        ) {
          id
          created_at
        }
        open_orders: orders_aggregate(
          where: {
            client_id: { _eq: $clientId }
            payment_method: { _in: $paymentMethods }
            current_status: { _nin: [complete, cancelled, failed, refunded] }
          }
        ) {
          aggregate {
            count
          }
        }
        completed_orders: orders_aggregate(
          where: {
            client_id: { _eq: $clientId }
            payment_method: { _in: $paymentMethods }
            current_status: { _eq: complete }
          }
        ) {
          aggregate {
            count
          }
        }
      }
    `;

    const res = await this.hasuraSystemService.executeQuery(query, {
      userId: params.userId,
      clientId: params.clientId,
      cutoff,
      paymentMethods: [CASH_AT_PICKUP_PAYMENT_METHOD, CASH_AT_DELIVERY_PAYMENT_METHOD],
    });

    return evaluateBuyerCashStanding({
      activeStrikes90d: res.client_cash_pickup_strikes ?? [],
      openCashOrdersCount: Number(res.open_orders?.aggregate?.count ?? 0),
      completedCashOrdersCount: Number(
        res.completed_orders?.aggregate?.count ?? 0
      ),
      now,
    });
  }

  /**
   * Batched reliability lookup for business/delegate order views (zero N+1).
   * Uses the partial indexes on orders and client_cash_pickup_strikes.
   */
  async getBuyerReliabilityMap(
    clientIds: string[]
  ): Promise<Map<string, BuyerReliabilitySummary>> {
    const unique = [...new Set(clientIds.filter(Boolean))];
    const map = new Map<string, BuyerReliabilitySummary>();
    if (unique.length === 0) return map;

    const cutoff = this.ninetyDayCutoffIso();
    const query = `
      query GetBuyersReliabilityBatch(
        $clientIds: [uuid!]!
        $cutoff: timestamptz!
      ) {
        completed: orders(
          where: {
            client_id: { _in: $clientIds }
            current_status: { _eq: complete }
          }
        ) {
          client_id
        }
        strikes: client_cash_pickup_strikes(
          where: {
            client_id: { _in: $clientIds }
            cleared_at: { _is_null: true }
            created_at: { _gte: $cutoff }
          }
        ) {
          client_id
        }
      }
    `;

    try {
      const res = await this.hasuraSystemService.executeQuery(query, {
        clientIds: unique,
        cutoff,
      });
      const completedCounts = new Map<string, number>();
      for (const row of res.completed ?? []) {
        completedCounts.set(
          row.client_id,
          (completedCounts.get(row.client_id) ?? 0) + 1
        );
      }
      const strikeCounts = new Map<string, number>();
      for (const row of res.strikes ?? []) {
        strikeCounts.set(
          row.client_id,
          (strikeCounts.get(row.client_id) ?? 0) + 1
        );
      }
      for (const id of unique) {
        map.set(
          id,
          buildBuyerReliabilitySummary({
            completedOrdersCount: completedCounts.get(id) ?? 0,
            noshowStrikes90d: strikeCounts.get(id) ?? 0,
          })
        );
      }
    } catch (error: any) {
      this.logger.warn(
        `Failed to load buyer reliability batch: ${error?.message || error}`
      );
    }
    return map;
  }

  /**
   * Record a verified Cash at Pickup no-show strike (idempotent per order_id)
   * and return the buyer's updated 90-day strike count & penalty level.
   */
  async recordNoShowStrike(params: {
    orderId: string;
    userId: string;
    clientId: string;
    businessId: string;
    businessLocationId: string;
    recordedByUserId: string;
    notes?: string;
  }): Promise<RecordedCashStrikeResult> {
    const upsertMutation = `
      mutation RecordCashPickupStrike(
        $object: client_cash_pickup_strikes_insert_input!
      ) {
        insert_client_cash_pickup_strikes_one(
          object: $object
          on_conflict: {
            constraint: client_cash_pickup_strikes_order_id_key
            update_columns: []
          }
        ) {
          id
          created_at
        }
      }
    `;

    const inserted = await this.hasuraSystemService.executeMutation(
      upsertMutation,
      {
        object: {
          order_id: params.orderId,
          user_id: params.userId,
          client_id: params.clientId,
          business_id: params.businessId,
          business_location_id: params.businessLocationId,
          recorded_by_user_id: params.recordedByUserId,
          reason: 'client_no_show',
          notes: params.notes?.trim() || null,
        },
      }
    );

    const cutoff = this.ninetyDayCutoffIso();
    const countRes = await this.hasuraSystemService.executeQuery(
      `
      query CountActiveCashStrikes($userId: uuid!, $cutoff: timestamptz!) {
        client_cash_pickup_strikes(
          where: {
            user_id: { _eq: $userId }
            cleared_at: { _is_null: true }
            created_at: { _gte: $cutoff }
          }
          order_by: { created_at: desc }
        ) {
          id
          created_at
        }
      }
      `,
      { userId: params.userId, cutoff }
    );

    const active = countRes.client_cash_pickup_strikes ?? [];
    const strikes90d = active.length;
    const penalty = penaltyForStrikeCount(strikes90d);
    const strikeId =
      inserted.insert_client_cash_pickup_strikes_one?.id ??
      active[0]?.id ??
      '';
    const cooldownUntil =
      penalty === 'cooldown_14d' && active[0]?.created_at
        ? computeStrikeCooldownUntil(active[0].created_at)
        : null;

    return { strikeId, strikes90d, penalty, cooldownUntil };
  }

  /**
   * Good-faith forgiveness: 5 consecutive completed Cash at Pickup orders
   * after the latest active strike clears the oldest active strike.
   */
  async applyCompletedOrderForgiveness(params: {
    userId: string;
    clientId: string;
  }): Promise<{ forgiven: boolean; clearedStrikeId?: string }> {
    const cutoff = this.ninetyDayCutoffIso();
    const strikesRes = await this.hasuraSystemService.executeQuery(
      `
      query ActiveStrikesForForgiveness($userId: uuid!, $cutoff: timestamptz!) {
        active: client_cash_pickup_strikes(
          where: {
            user_id: { _eq: $userId }
            cleared_at: { _is_null: true }
            created_at: { _gte: $cutoff }
          }
          order_by: { created_at: asc }
        ) {
          id
          created_at
        }
        latest_cleared: client_cash_pickup_strikes(
          where: {
            user_id: { _eq: $userId }
            cleared_reason: { _eq: "five_completed_orders" }
          }
          order_by: { cleared_at: desc }
          limit: 1
        ) {
          cleared_at
        }
      }
      `,
      { userId: params.userId, cutoff }
    );

    const active: Array<{ id: string; created_at: string }> =
      strikesRes.active ?? [];
    if (active.length === 0) return { forgiven: false };

    const latestStrikeAt = active[active.length - 1].created_at;
    const lastForgivenAt = strikesRes.latest_cleared?.[0]?.cleared_at ?? null;
    const sinceIso =
      lastForgivenAt && Date.parse(lastForgivenAt) > Date.parse(latestStrikeAt)
        ? lastForgivenAt
        : latestStrikeAt;

    const completedRes = await this.hasuraSystemService.executeQuery(
      `
      query CompletedCashOrdersSince(
        $clientId: uuid!
        $paymentMethod: String!
        $since: timestamptz!
      ) {
        orders_aggregate(
          where: {
            client_id: { _eq: $clientId }
            payment_method: { _eq: $paymentMethod }
            current_status: { _eq: complete }
            completed_at: { _gt: $since }
          }
        ) {
          aggregate {
            count
          }
        }
      }
      `,
      {
        clientId: params.clientId,
        paymentMethod: CASH_AT_PICKUP_PAYMENT_METHOD,
        since: sinceIso,
      }
    );

    const completedSince = Number(
      completedRes.orders_aggregate?.aggregate?.count ?? 0
    );
    if (completedSince < CASH_AT_PICKUP_FORGIVENESS_COMPLETED_COUNT) {
      return { forgiven: false };
    }

    const oldestStrike = active[0];
    await this.hasuraSystemService.executeMutation(
      `
      mutation ForgiveCashPickupStrike($id: uuid!, $clearedAt: timestamptz!) {
        update_client_cash_pickup_strikes_by_pk(
          pk_columns: { id: $id }
          _set: {
            cleared_at: $clearedAt
            cleared_reason: "five_completed_orders"
          }
        ) {
          id
        }
      }
      `,
      { id: oldestStrike.id, clearedAt: new Date().toISOString() }
    );

    return { forgiven: true, clearedStrikeId: oldestStrike.id };
  }

  /**
   * Buyer 24-hour dispute on a recorded Cash at Pickup no-show strike.
   */
  async disputeNoShowStrike(params: {
    orderId: string;
    userId: string;
    notes: string;
    now?: Date;
  }) {
    const trimmed = params.notes?.trim();
    if (!trimmed) {
      throw new HttpException(
        'Please include a short explanation for your dispute.',
        HttpStatus.BAD_REQUEST
      );
    }

    const res = await this.hasuraSystemService.executeQuery(
      `
      query GetStrikeForDispute($orderId: uuid!, $userId: uuid!) {
        client_cash_pickup_strikes(
          where: { order_id: { _eq: $orderId }, user_id: { _eq: $userId } }
          limit: 1
        ) {
          id
          created_at
          disputed_at
          dispute_status
          cleared_at
        }
      }
      `,
      { orderId: params.orderId, userId: params.userId }
    );

    const strike = res.client_cash_pickup_strikes?.[0];
    if (!strike) {
      throw new HttpException(
        'No-show strike not found for this order.',
        HttpStatus.NOT_FOUND
      );
    }
    if (strike.cleared_at) {
      throw new HttpException(
        'This strike has already been cleared.',
        HttpStatus.BAD_REQUEST
      );
    }
    if (strike.disputed_at) {
      throw new HttpException(
        'A dispute has already been submitted for this strike.',
        HttpStatus.BAD_REQUEST
      );
    }
    if (!isWithinDisputeWindow(strike.created_at, params.now)) {
      throw new HttpException(
        'Strikes can only be disputed within 24 hours of being recorded.',
        HttpStatus.BAD_REQUEST
      );
    }

    const disputedAt = (params.now ?? new Date()).toISOString();
    const updated = await this.hasuraSystemService.executeMutation(
      `
      mutation SubmitStrikeDispute(
        $id: uuid!
        $disputedAt: timestamptz!
        $notes: String!
      ) {
        update_client_cash_pickup_strikes_by_pk(
          pk_columns: { id: $id }
          _set: {
            disputed_at: $disputedAt
            dispute_notes: $notes
            dispute_status: "pending"
          }
        ) {
          id
          order_id
          disputed_at
          dispute_status
        }
      }
      `,
      { id: strike.id, disputedAt, notes: trimmed }
    );

    return {
      success: true,
      strike: updated.update_client_cash_pickup_strikes_by_pk,
    };
  }

  async loadCashPickupNoshowClock(order: {
    id: string;
    eat_in?: boolean | null;
    is_cooked_food_pickup?: boolean | null;
    fulfillment_method?: string | null;
    business_location?: {
      is_restaurant?: boolean | null;
      country_code?: string | null;
      address?: { country?: string | null } | null;
    } | null;
    order_items?: Array<any> | null;
  }): Promise<CashPickupNoshowClock> {
    const isFood = isOrderFoodOrRestaurantForCashGrace(order);
    const country = normalizeFeeCountryCode(
      order.business_location?.country_code ??
        order.business_location?.address?.country
    );
    const configKey = isFood
      ? CASH_PICKUP_NOSHOW_GRACE_MINUTES_FOOD_KEY
      : CASH_PICKUP_NOSHOW_GRACE_MINUTES_RETAIL_KEY;

    const [cfgRes, readyRes] = await Promise.all([
      this.hasuraSystemService.executeQuery(
        `
        query CashPickupGraceMinutes($key: String!, $country: String) {
          application_configurations(
            where: {
              config_key: { _eq: $key }
              status: { _eq: "active" }
              _or: [
                { country_code: { _eq: $country } }
                { country_code: { _is_null: true } }
              ]
            }
          ) {
            country_code
            number_value
          }
        }
        `,
        { key: configKey, country }
      ),
      this.hasuraSystemService.executeQuery(
        `
        query CashPickupReadyAt($orderId: uuid!) {
          order_status_history(
            where: { order_id: { _eq: $orderId }, status: { _eq: ready_for_pickup } }
            order_by: { created_at: asc }
            limit: 1
          ) {
            created_at
          }
        }
        `,
        { orderId: order.id }
      ),
    ]);

    const rows: Array<{
      country_code?: string | null;
      number_value?: number | string | null;
    }> = cfgRes?.application_configurations ?? [];
    const match =
      (country
        ? rows.find(
            (r) => String(r.country_code ?? '').toUpperCase() === country
          )
        : undefined) ?? rows.find((r) => !r.country_code);

    const configured =
      match?.number_value != null ? Number(match.number_value) : null;
    const graceMinutes = resolveCashPickupGraceMinutes(
      isFood,
      isFood ? configured : null,
      isFood ? null : configured
    );

    const readyIso = readyRes?.order_status_history?.[0]?.created_at;
    const readyAt = readyIso ? new Date(readyIso) : null;
    return evaluateCashPickupNoshowClock(
      readyAt && !Number.isNaN(readyAt.getTime()) ? readyAt : null,
      graceMinutes
    );
  }

  async loadStaleExpireHours(): Promise<number> {
    try {
      const res = await this.hasuraSystemService.executeQuery(
        `
        query CashPickupStaleExpireHours($key: String!) {
          application_configurations(
            where: {
              config_key: { _eq: $key }
              status: { _eq: "active" }
              country_code: { _is_null: true }
            }
            limit: 1
          ) {
            number_value
          }
        }
        `,
        { key: CASH_PICKUP_STALE_EXPIRE_HOURS_KEY }
      );
      const val = Number(res?.application_configurations?.[0]?.number_value);
      if (Number.isFinite(val) && val >= 2 && val <= 168) return val;
    } catch (error: any) {
      this.logger.warn(
        `Failed to load cash_pickup_stale_expire_hours: ${error?.message}`
      );
    }
    return DEFAULT_CASH_PICKUP_STALE_EXPIRE_HOURS;
  }
}
