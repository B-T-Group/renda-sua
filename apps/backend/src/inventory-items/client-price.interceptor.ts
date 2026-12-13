import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { map, Observable } from 'rxjs';
import { clientUnitPrice } from '../order-pricing/order-pricing.util';

const MAX_DEPTH = 8;

export interface ClientPriceStats {
  priced: number;
  missingRate: number;
}

function currencyOf(row: Record<string, any>): string | null {
  return row?.item?.currency ?? row?.currency ?? null;
}

function hasPrice(value: unknown): boolean {
  return value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value));
}

/**
 * Adds buyer prices next to every merchant price in an inventory-items response.
 * Existing fields are never changed (the API is load-bearing): selling_price,
 * original_price and discounted_price stay the merchant prices, and
 * client_price / client_original_price / client_discounted_price are added. Variant
 * overrides and catalog variants get client_price too. A listing row is recognised by
 * selling_price + commission_bps (the Hasura computed field the queries select).
 */
export function attachClientPrices(
  value: unknown,
  stats: ClientPriceStats = { priced: 0, missingRate: 0 },
  depth = 0
): ClientPriceStats {
  if (depth > MAX_DEPTH || value === null || typeof value !== 'object') return stats;
  if (Array.isArray(value)) {
    for (const entry of value) attachClientPrices(entry, stats, depth + 1);
    return stats;
  }
  const row = value as Record<string, any>;
  if ('selling_price' in row && 'commission_bps' in row && hasPrice(row.selling_price)) {
    const bps =
      row.commission_bps === null || row.commission_bps === undefined || row.commission_bps === ''
        ? NaN
        : Number(row.commission_bps);
    if (!Number.isFinite(bps)) {
      stats.missingRate += 1;
    } else {
      const currency = currencyOf(row);
      row.client_price = clientUnitPrice(row.selling_price, bps, currency, row);
      if (hasPrice(row.original_price)) {
        const sameAsBase = Number(row.original_price) === Number(row.selling_price);
        row.client_original_price = clientUnitPrice(
          row.original_price,
          bps,
          currency,
          sameAsBase ? row : null
        );
      }
      if (hasPrice(row.discounted_price)) {
        // Deals apply to the buyer price exactly as at checkout (orders.service).
        const base = row.client_original_price ?? row.client_price;
        const value = Number(row.deal_discount_value);
        if (row.deal_discount_type === 'percentage' && Number.isFinite(value)) {
          row.client_discounted_price = Math.max(0, base - (base * value) / 100);
        } else if (row.deal_discount_type === 'fixed' && Number.isFinite(value)) {
          row.client_discounted_price = Math.max(0, base - value);
        } else if (Number(row.discounted_price) === Number(row.original_price ?? row.selling_price)) {
          row.client_discounted_price = base;
        } else {
          row.client_discounted_price = clientUnitPrice(row.discounted_price, bps, currency);
        }
      }
      for (const override of Array.isArray(row.variant_price_overrides)
        ? row.variant_price_overrides
        : []) {
        if (override && hasPrice(override.selling_price)) {
          override.client_price = clientUnitPrice(override.selling_price, bps, currency, override);
        }
      }
      for (const variant of Array.isArray(row.item?.item_variants) ? row.item.item_variants : []) {
        if (variant && hasPrice(variant.price)) {
          variant.client_price = clientUnitPrice(variant.price, bps, currency, variant);
        }
      }
      stats.priced += 1;
    }
  }
  for (const key of Object.keys(row)) {
    const child = row[key];
    if (child && typeof child === 'object') attachClientPrices(child, stats, depth + 1);
  }
  return stats;
}

/**
 * The price a client sorts by: the buyer sale price (deal applied), else the buyer list price,
 * else the merchant price when a row has no rate. Adds the client_* fields as a side effect,
 * exactly as the response interceptor would.
 */
export function buyerSortPrice(row: Record<string, any>): number {
  attachClientPrices(row);
  const price = row.client_discounted_price ?? row.client_price ?? row.discounted_price ?? row.selling_price;
  const n = Number(price);
  return Number.isFinite(n) ? n : Number.POSITIVE_INFINITY;
}

@Injectable()
export class ClientPriceInterceptor implements NestInterceptor {
  private readonly logger = new Logger('InventoryClientPrice');

  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      map((body) => {
        try {
          const stats = attachClientPrices(body);
          if (stats.missingRate > 0) {
            // Metric line (CloudWatch metric filter on inventory_client_price_missing_rate).
            this.logger.warn(
              `inventory_client_price_missing_rate rows=${stats.missingRate} priced=${stats.priced}`
            );
          }
        } catch (error: any) {
          this.logger.error(`inventory_client_price_failed ${error?.message}`);
        }
        return body;
      })
    );
  }
}
