import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type {
  LaunchPromoPublicSummary,
  LaunchPromoSlot,
} from './launch-promo.types';

/**
 * The 0% launch promo campaign has been retired for all businesses (Samuel, 2026-12-19).
 * Historical tables (business_launch_promo_slots / business_launch_promo_consumptions)
 * remain intact for audit; all active claiming, consumption, and display hooks return
 * inactive/null so existing clients gracefully hide promo UI.
 */
@Injectable()
export class LaunchPromoService {
  private readonly logger = new Logger(LaunchPromoService.name);

  constructor(private readonly databaseService: DatabaseService) {}

  async claimSlotIfAvailable(
    _businessId: string,
    _countryCode?: string | null
  ): Promise<LaunchPromoSlot | null> {
    return null;
  }

  async confirmSlot(_businessId: string): Promise<void> {
    return;
  }

  async consumePromoOrder(
    _businessId: string,
    _orderId: string
  ): Promise<boolean> {
    return false;
  }

  async promoAvailableForBusiness(_businessId: string): Promise<boolean> {
    return false;
  }

  /** Historical audit lookup: true when a past order already consumed a 0% promo slot. */
  async orderConsumedPromo(orderId: string): Promise<boolean> {
    if (!orderId) return false;
    try {
      const rows = await this.databaseService.query<{ order_id: string }>(
        `SELECT order_id FROM public.business_launch_promo_consumptions WHERE order_id = $1 LIMIT 1`,
        [orderId]
      );
      return rows.length > 0;
    } catch (error: any) {
      this.logger.warn(`Launch promo lookup failed for ${orderId}: ${error?.message}`);
      return false;
    }
  }

  async restorePromoOrder(_businessId: string, _orderId: string): Promise<void> {
    return;
  }

  async getPublicSummaryForCountry(
    _countryCode?: string | null
  ): Promise<LaunchPromoPublicSummary | null> {
    return null;
  }

  async getSlotForBusiness(
    _businessId: string
  ): Promise<LaunchPromoSlot | null> {
    return null;
  }

  async releaseExpiredSlots(): Promise<{ released: number }> {
    return { released: 0 };
  }
}
