import { isCashAtDeliveryOrder } from '../orders/cash-at-delivery.util';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { AccountsService } from '../accounts/accounts.service';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { LaunchPromoService } from '../launch-promo/launch-promo.service';
import { GiveChangePayoutService } from '../mobile-payments/give-change-payout.service';
import { NotificationsService } from '../notifications/notifications.service';
import type { WalletCreditCommissionType } from '../notifications/wallet-credit-push.messages';
import {
  PaymentRail,
  PaymentRoutingService,
} from '../stripe-payments/payment-routing.service';
import { StripePayoutService } from '../stripe-payments/stripe-payout.service';
import { StripeAutoPayoutService } from '../stripe-auto-payout/stripe-auto-payout.service';
import { Partners } from './generated-types';
import { CommissionBreakdown, CommissionConfig } from './types';
import { getItemCommissionPercent } from './business-account-type';
import { CommissionConfigService } from './commission-config.service';
import { RepresentativeCommissionService } from '../representative-commission/representative-commission.service';
import { fromMinor, percentOfMinor, roundToMinor, toMinor } from './money-rounding';
import { commissionPercentToBps, PRICING_VERSION_NET } from '../order-pricing/order-pricing.util';

interface CashDeliveryPartnerOrder {
  id: string;
  order_number: string;
  payment_method: string;
  payment_status: string | null;
  current_status: string;
  delivery_confirmation_method: string | null;
  currency: string;
  subtotal: number;
  pricing_version: number | null;
  commission_amount: number | null;
  base_delivery_fee: number | null;
  per_km_delivery_fee: number | null;
  delivery_fee_waived: boolean | null;
  business_location_id: string | null;
}

interface CashDeliveryPartnerShare {
  type: 'item_sale' | 'base_delivery_fee' | 'per_km_delivery_fee';
  amount: number;
  percentage: number;
}

@Injectable()
export class CommissionsService {
  private readonly logger = new Logger(CommissionsService.name);

  constructor(
    private readonly accountsService: AccountsService,
    private readonly hasuraSystemService: HasuraSystemService,
    private readonly giveChangePayoutService: GiveChangePayoutService,
    private readonly notificationsService: NotificationsService,
    private readonly paymentRoutingService: PaymentRoutingService,
    private readonly stripePayoutService: StripePayoutService,
    private readonly launchPromoService: LaunchPromoService,
    @Optional() private readonly portfolio?: RepresentativeCommissionService,
    @Optional() private readonly autoPayout?: StripeAutoPayoutService,
    @Optional() private readonly commissionConfigService?: CommissionConfigService
  ) {}

  /**
   * Calculate agent earnings for a specific order (synchronous version)
   * Takes order and config as input for better performance
   */
  calculateAgentEarningsSync(
    order: {
      id: string;
      base_delivery_fee: number;
      per_km_delivery_fee: number;
      currency: string;
      first_order_delivery_fee_promo?: boolean;
    },
    isAgentVerified: boolean,
    config: CommissionConfig
  ): {
    totalEarnings: number;
    baseDeliveryCommission: number;
    perKmDeliveryCommission: number;
    currency: string;
  } {
    try {
      // Calculate base delivery fee commission for agent
      const baseDeliveryCommission = this.calculateBaseDeliveryFeeCommissions(
        order.base_delivery_fee,
        isAgentVerified,
        config,
        [], // Empty partners array since we only want agent portion
        !!order.first_order_delivery_fee_promo,
        order.currency
      ).agent;

      // Calculate per-km delivery fee commission for agent
      const perKmDeliveryCommission = this.calculatePerKmDeliveryFeeCommissions(
        order.per_km_delivery_fee,
        isAgentVerified,
        config,
        [], // Empty partners array since we only want agent portion
        order.currency
      ).agent;

      const totalEarnings = roundToMinor(
        baseDeliveryCommission + perKmDeliveryCommission,
        order.currency
      );

      return {
        totalEarnings,
        baseDeliveryCommission,
        perKmDeliveryCommission,
        currency: order.currency,
      };
    } catch (error: any) {
      this.logger.error(`Failed to calculate agent earnings: ${error.message}`);
      throw error;
    }
  }

  /**
   * Calculate agent earnings for a specific order
   */
  async calculateAgentEarnings(
    orderId: string,
    isAgentVerified: boolean
  ): Promise<{
    totalEarnings: number;
    baseDeliveryCommission: number;
    perKmDeliveryCommission: number;
    currency: string;
  }> {
    try {
      // Get order details
      const order = await this.getOrderById(orderId);
      if (!order) {
        throw new Error('Order not found');
      }

      // Get commission configurations
      const config = await this.getCommissionConfigs();

      // Calculate base delivery fee commission for agent
      const baseDeliveryCommission = this.calculateBaseDeliveryFeeCommissions(
        order.base_delivery_fee,
        isAgentVerified,
        config,
        [], // Empty partners array since we only want agent portion
        !!order.first_order_delivery_fee_promo,
        order.currency
      ).agent;

      // Calculate per-km delivery fee commission for agent
      const perKmDeliveryCommission = this.calculatePerKmDeliveryFeeCommissions(
        order.per_km_delivery_fee,
        isAgentVerified,
        config,
        [], // Empty partners array since we only want agent portion
        order.currency
      ).agent;

      const totalEarnings = roundToMinor(
        baseDeliveryCommission + perKmDeliveryCommission,
        order.currency
      );

      return {
        totalEarnings,
        baseDeliveryCommission,
        perKmDeliveryCommission,
        currency: order.currency,
      };
    } catch (error: any) {
      this.logger.error(`Failed to calculate agent earnings: ${error.message}`);
      throw error;
    }
  }

  /**
   * Get order by ID
   */
  private async getOrderById(orderId: string): Promise<any> {
    const query = `
      query GetOrderById($orderId: uuid!) {
        orders_by_pk(id: $orderId) {
          id
          order_number
          base_delivery_fee
          per_km_delivery_fee
          delivery_fee_waived
          first_order_delivery_fee_promo
          currency
          subtotal
          assigned_agent {
            id
            is_verified
            user_id
          }
        }
      }
    `;

    const response = await this.hasuraSystemService.executeQuery(query, {
      orderId,
    });
    return response.orders_by_pk;
  }

  /**
   * Calculate commission breakdown for an order.
   * Uses business_location commission override when order has business_location_id.
   */
  async calculateCommissions(
    order: any,
    options?: { forceZeroItemCommission?: boolean }
  ): Promise<CommissionBreakdown> {
    try {
      const businessLocationId = order.business_location_id ?? order.business_location?.id ?? null;
      const config = await this.getCommissionConfigs(businessLocationId);
      if (options?.forceZeroItemCommission) {
        config.rendasuaItemCommissionPercentage = 0;
      }

      const partners = await this.getActivePartners();

      const baseDeliveryFeeBreakdown = this.withoutCollectedDeliveryRevenue(
        this.calculateBaseDeliveryFeeCommissions(
          order.base_delivery_fee,
          order.assigned_agent?.is_verified || false,
          config,
          partners,
          !!order.first_order_delivery_fee_promo,
          order.currency
        ),
        !!order.delivery_fee_waived
      );

      const perKmDeliveryFeeBreakdown = this.withoutCollectedDeliveryRevenue(
        this.calculatePerKmDeliveryFeeCommissions(
          order.per_km_delivery_fee,
          order.assigned_agent?.is_verified || false,
          config,
          partners,
          order.currency
        ),
        !!order.delivery_fee_waived
      );

      const itemCommissionBreakdown = this.calculateItemCommission(
        order.subtotal,
        config.rendasuaItemCommissionPercentage,
        partners,
        order.currency
      );

      const orderSubtotalBreakdown = this.calculateOrderSubtotalBreakdown(
        order.subtotal,
        config.rendasuaItemCommissionPercentage,
        order.currency
      );

      return {
        baseDeliveryFee: baseDeliveryFeeBreakdown,
        perKmDeliveryFee: perKmDeliveryFeeBreakdown,
        itemCommission: itemCommissionBreakdown,
        orderSubtotal: orderSubtotalBreakdown,
      };
    } catch (error: any) {
      this.logger.error(`Failed to calculate commissions: ${error.message}`);
      throw error;
    }
  }

  /**
   * Distribute item-side commissions and business subtotal (on agent pickup).
   */
  async distributeItemCommissions(order: any): Promise<void> {
    // Cash at Delivery: the agent already paid the merchant in cash at pickup.
    if (isCashAtDeliveryOrder(order)) return;
    const netPricing = await this.loadNetPricing(order?.id);
    if (netPricing && Number(netPricing.pricing_version) >= PRICING_VERSION_NET) {
      await this.settleNetPricedItems({ ...order, ...netPricing });
      return;
    }
    await this.settleItemCommissions(order, false);
  }

  /**
   * Pay only active partners for a completed Cash at Delivery order (cash or
   * doorstep Mobile Money). Same shares and idempotency keys as online settlement.
   * Partner shares come from Rendasua's portion; agent cash debt is unchanged.
   * Merchant and agent receive no wallet payout here.
   */
  async distributeCashDeliveryPartnerCommissions(
    orderId: string
  ): Promise<void> {
    const order = await this.loadCompletedCashDeliveryForPartners(orderId);
    if (!order) return;
    const partners = await this.getActivePartners();
    if (partners.length === 0) return;

    const failures: string[] = [];
    for (const partner of partners) {
      const shares: CashDeliveryPartnerShare[] = [
        {
          type: 'item_sale',
          amount: await this.cashDeliveryPartnerItemShare(order, partner),
          percentage: partner.item_commission,
        },
      ];
      if (!order.delivery_fee_waived) {
        shares.push(
          {
            type: 'base_delivery_fee',
            amount: this.partnerDeliveryShare(
              Number(order.base_delivery_fee) || 0,
              partner.base_delivery_fee_commission,
              order.currency
            ),
            percentage: partner.base_delivery_fee_commission,
          },
          {
            type: 'per_km_delivery_fee',
            amount: this.partnerDeliveryShare(
              Number(order.per_km_delivery_fee) || 0,
              partner.per_km_delivery_fee_commission,
              order.currency
            ),
            percentage: partner.per_km_delivery_fee_commission,
          }
        );
      }
      for (const share of shares) {
        if (!(share.amount > 0)) continue;
        try {
          await this.payCashDeliveryPartnerShare(order, partner, share);
        } catch (error: any) {
          failures.push(String(error?.message ?? error));
        }
      }
    }
    if (failures.length > 0) {
      throw new Error(
        'Cash at Delivery partner payout failed for order ' +
          order.order_number +
          ': ' +
          failures.join('; ')
      );
    }
  }

  private async payCashDeliveryPartnerShare(
    order: CashDeliveryPartnerOrder,
    partner: Partners,
    share: CashDeliveryPartnerShare
  ): Promise<void> {
    const pay = () =>
      this.payCommission(
        order,
        partner.user_id,
        'partner',
        share.type,
        share.amount,
        order.currency,
        share.percentage
      );
    try {
      await pay();
    } catch (error: any) {
      this.logger.warn(
        'Retrying Cash at Delivery partner payout for order ' +
          order.order_number +
          ': ' +
          String(error?.message ?? error)
      );
      await pay();
    }
  }

  private async loadCompletedCashDeliveryForPartners(
    orderId: string
  ): Promise<CashDeliveryPartnerOrder | null> {
    const query =
      'query CashDeliveryPartnerOrder($id: uuid!) { orders_by_pk(id: $id) { ' +
      'id order_number payment_method payment_status current_status ' +
      'delivery_confirmation_method currency subtotal pricing_version commission_amount ' +
      'base_delivery_fee per_km_delivery_fee delivery_fee_waived business_location_id } }';
    const result = await this.hasuraSystemService.executeQuery<{
      orders_by_pk: CashDeliveryPartnerOrder | null;
    }>(query, { id: orderId });
    const order = result?.orders_by_pk;
    if (
      !order ||
      !isCashAtDeliveryOrder(order) ||
      order.current_status !== 'complete' ||
      order.payment_status !== 'paid' ||
      !['agent_cash_delivery', 'agent_momo_delivery'].includes(
        order.delivery_confirmation_method ?? ''
      )
    ) {
      return null;
    }
    return order;
  }

  private async cashDeliveryPartnerItemShare(
    order: CashDeliveryPartnerOrder,
    partner: Partners
  ): Promise<number> {
    if (Number(order.pricing_version) >= PRICING_VERSION_NET) {
      const commissionMinor = Math.max(
        0,
        toMinor(Number(order.commission_amount) || 0, order.currency)
      );
      return fromMinor(
        percentOfMinor(commissionMinor, partner.item_commission),
        order.currency
      );
    }
    const config = await this.getCommissionConfigs(
      order.business_location_id ?? null
    );
    const split = this.splitItemSubtotal(
      Number(order.subtotal) || 0,
      config.rendasuaItemCommissionPercentage,
      [partner],
      order.currency
    );
    return split.partnerShares[0]?.amount ?? 0;
  }

  /**
   * Checkout commission for net pricing (pricing_version 2): the rate of the business's
   * plan and country, and whether the 0% launch promo applies, both fixed on the order.
   */
  async resolveCheckoutCommission(params: {
    businessLocationId: string | null;
    businessId: string | null;
    /** 'pickup' (incl. eat-in) pays the pickup rate; delivery / shipping the plan rate. */
    fulfillment?: string | null;
  }): Promise<{ commissionRateBps: number; promoApplied: boolean }> {
    // Item rate only: skips the agent delivery-commission lookup in getCommissionConfigs.
    const commissionRateBps = commissionPercentToBps(
      await this.resolveItemCommissionPercent(
        params.businessLocationId,
        params.fulfillment ?? 'delivery'
      )
    );
    // 0% launch promo ended for all businesses (Samuel, 2026-12-19).
    return { commissionRateBps, promoApplied: false };
  }

  /** Saved checkout pricing for an order; null when the columns are unreadable. */
  private async loadNetPricing(orderId?: string | null): Promise<{
    pricing_version: number;
    merchant_items_subtotal: number | null;
    commission_amount: number | null;
    commission_rate_bps: number | null;
    commission_promo_applied: boolean;
    item_tax_amount: number | null;
    business_net_total: number | null;
  } | null> {
    if (!orderId) return null;
    const res = await this.hasuraSystemService.executeQuery(
      `query OrderNetPricing($id: uuid!) {
        orders_by_pk(id: $id) {
          pricing_version
          merchant_items_subtotal
          commission_amount
          commission_rate_bps
          commission_promo_applied
          item_tax_amount
          business_net_total
        }
      }`,
      { id: orderId }
    );
    return res?.orders_by_pk ?? null;
  }

  /**
   * Net pricing settlement: the business location wallet gets exactly the saved
   * business_net_total (merchant items + item tax). Rendasua (and partners, from
   * Rendasua's share) get the saved commission_amount. Discounts and credits are
   * Rendasua-funded, so they never reduce the business credit. Commission and service-fee
   * tax stay on the platform as Rendasua's liability (not credited to any wallet).
   */
  private async settleNetPricedItems(order: any): Promise<void> {
    const currency = order.currency || 'XAF';

    const rendasuaHQUser = await this.getRendasuaHQUser();
    if (!rendasuaHQUser) {
      throw new Error('RendaSua HQ user not found');
    }
    const commissionMinor = Math.max(0, toMinor(Number(order.commission_amount) || 0, currency));
    if (commissionMinor > 0) {
      const partners = await this.getActivePartners();
      let partnerMinor = 0;
      for (const partner of partners) {
        const minor = percentOfMinor(commissionMinor, partner.item_commission);
        if (minor <= 0) continue;
        partnerMinor += minor;
        await this.payCommission(
          order,
          partner.user_id,
          'partner',
          'item_sale',
          fromMinor(minor, currency),
          currency,
          partner.item_commission
        );
      }
      const hqMinor = commissionMinor - partnerMinor;
      if (hqMinor > 0) {
        await this.payCommission(
          order,
          rendasuaHQUser.id,
          'rendasua',
          'item_sale',
          fromMinor(hqMinor, currency),
          currency,
          order.commission_rate_bps != null ? Number(order.commission_rate_bps) / 100 : undefined
        );
      }
    }
    const businessNet = Number(order.business_net_total);
    if (businessNet > 0) {
      await this.processOrderSubtotalPayment(order, { business: businessNet, rendasua: 0 });
    }
    await this.creditServiceFee(order, rendasuaHQUser);
    await this.recordPortfolioAccrual(order, !!order.commission_promo_applied);
  }

  private async settleItemCommissions(
    order: any,
    forceZeroItemCommission: boolean
  ): Promise<void> {
    const breakdown = await this.calculateCommissions(order, {
      forceZeroItemCommission,
    });
    const rendasuaHQUser = await this.getRendasuaHQUser();
    if (!rendasuaHQUser) {
      throw new Error('RendaSua HQ user not found');
    }
    const partners = await this.getActivePartners();
    await this.processItemCommissions(
      order,
      breakdown.itemCommission,
      rendasuaHQUser,
      partners,
      forceZeroItemCommission
    );
    await this.processOrderSubtotalPayment(order, breakdown.orderSubtotal);
    await this.creditServiceFee(order, rendasuaHQUser);
    await this.recordPortfolioAccrual(order, forceZeroItemCommission);
  }

  private async recordPortfolioAccrual(order: any, forceZero: boolean): Promise<void> {
    if (!this.portfolio || !order?.id || !order.business_id) return;
    try {
      await this.portfolio.accrue(await this.portfolioOrder(order, forceZero));
    } catch (error: any) {
      this.logger.error(`Portfolio accrual failed: ${error.message}`);
    }
  }

  private async portfolioOrder(order: any, forceZero: boolean) {
    const locationId = order.business_location_id ?? order.business_location?.id ?? null;
    const savedCommission = order?.commission_amount;
    const hasSavedNetCommission =
      Number(order?.pricing_version) >= PRICING_VERSION_NET &&
      savedCommission != null &&
      savedCommission !== '' &&
      Number.isFinite(Number(savedCommission));
    const itemCommission = forceZero
      ? 0
      : hasSavedNetCommission
        ? Math.max(0, Number(savedCommission))
        : ((await this.portfolioCommissionBase(order)) *
            (await this.portfolioCommissionPercent(order, locationId))) /
          100;
    return {
      orderId: order.id,
      businessId: order.business_id,
      currency: order.currency,
      subtotal: Number(order.subtotal) || 0,
      itemCommission,
      deliveryFeeWaived: !!order.delivery_fee_waived,
      baseDeliveryFee: Number(order.base_delivery_fee) || 0,
      perKmDeliveryFee: Number(order.per_km_delivery_fee) || 0,
      firstOrderDiscount: Number(order.first_order_base_delivery_discount_amount) || 0,
      clientUserId: order.client?.user_id ?? null,
      countryCode: await this.portfolioCountry(order.business_id),
      completedAt: order.completed_at ?? null,
    };
  }

  /**
   * Amount the fallback commission rate applies to. Net-priced orders (pricing_version 2)
   * charge commission on the business's listed price (merchant_items_subtotal), so an
   * added_to_price order whose subtotal already includes the markup does not accrue
   * commission on commission. Legacy orders keep the order subtotal.
   */
  private async portfolioCommissionBase(order: any): Promise<number> {
    const merchantSubtotal = order?.merchant_items_subtotal;
    if (
      Number(order?.pricing_version) >= PRICING_VERSION_NET &&
      merchantSubtotal != null &&
      merchantSubtotal !== '' &&
      Number.isFinite(Number(merchantSubtotal))
    ) {
      return Math.max(0, Number(merchantSubtotal));
    }
    return Number(order.subtotal) || 0;
  }

  /**
   * Item commission % behind the representative portfolio accrual. Net-priced orders
   * (pricing_version 2) use the rate saved at checkout, so a pickup / eat-in order accrues on
   * its lower pickup commission (reps keep the same share of it, Samuel 2026-12-13) and a later
   * plan change never rewrites an order. Legacy orders keep the business's current plan rate.
   */
  private async portfolioCommissionPercent(order: any, locationId: string | null): Promise<number> {
    const savedBps = order?.commission_rate_bps;
    if (
      Number(order?.pricing_version) >= PRICING_VERSION_NET &&
      savedBps != null &&
      savedBps !== '' &&
      Number.isFinite(Number(savedBps))
    ) {
      return Number(savedBps) / 100;
    }
    const config = await this.getCommissionConfigs(locationId);
    return config.rendasuaItemCommissionPercentage;
  }

  /** Same ISO country the legacy 1% payout uses for this shop's agent. */
  private async portfolioCountry(businessId?: string | null): Promise<string> {
    const userId = await this.referringAgentUser(businessId);
    const country = userId ? await this.paymentRoutingService.getUserCountryCode(userId) : null;
    return (country || 'CM').toUpperCase();
  }

  private async referringAgentUser(businessId?: string | null): Promise<string | null> {
    if (!businessId) return null;
    const result = await this.hasuraSystemService.executeQuery(
      `query PortfolioAgentUser($id: uuid!) {
        businesses_by_pk(id: $id) { referring_agent { user_id } }
      }`,
      { id: businessId }
    );
    return result?.businesses_by_pk?.referring_agent?.user_id ?? null;
  }

  async portfolioReplacesLegacy(
    country: string | null,
    currency: string,
    at: Date
  ): Promise<boolean> {
    try {
      return (await this.portfolio?.replacesLegacy(country, currency, at)) === true;
    } catch (error: any) {
      this.logger.error(`Portfolio replace check failed: ${error.message}`);
      return false;
    }
  }

  async accruePortfolioForCompletedOrder(orderId: string): Promise<void> {
    try {
      const order = await this.completedPortfolioOrder(orderId);
      if (!order) return;
      const promo = await this.launchPromoService.orderConsumedPromo(orderId);
      await this.recordPortfolioAccrual(order, promo);
    } catch (error: any) {
      this.logger.error(`Portfolio completion accrual failed: ${error.message}`);
    }
  }

  private async completedPortfolioOrder(orderId: string): Promise<any | null> {
    const response = await this.hasuraSystemService.executeQuery(
      completedPortfolioOrderQuery(),
      { orderId }
    );
    const order = response?.orders_by_pk;
    if (!order || (order.current_status !== 'complete' && order.current_status !== 'delivered')) {
      return null;
    }
    return order;
  }

  /** Credit HQ the snapshotted service fee. Launch promo does not zero this. */
  private async creditServiceFee(
    order: { id: string; order_number: string; currency?: string; service_fee?: number },
    rendasuaHQUser: { id: string }
  ): Promise<void> {
    const amount = this.roundMoney(Number(order.service_fee) || 0);
    if (amount <= 0) return;
    await this.payCommission(
      order,
      rendasuaHQUser.id,
      'rendasua',
      'service_fee',
      amount,
      order.currency || 'XAF'
    );
  }

  /**
   * Distribute delivery fee commissions (on order completion).
   */
  async distributeDeliveryCommissions(order: any): Promise<void> {
    // Cash at Delivery: agent pay is recorded in the agent cash ledger.
    if (isCashAtDeliveryOrder(order)) return;
    const breakdown = await this.calculateCommissions(order);
    const rendasuaHQUser = await this.getRendasuaHQUser();
    if (!rendasuaHQUser) {
      throw new Error('RendaSua HQ user not found');
    }
    if (order.delivery_fee_waived) {
      // Client pays nothing: the platform funds only the agent's pay. Partner shares
      // and the HQ revenue share are not paid (there is no collected fee to share).
      await this.settleWaivedDeliveryAgentPay(order, breakdown, rendasuaHQUser);
      return;
    }
    const partners = await this.getActivePartners();
    await this.processBaseDeliveryFeeCommissions(
      order,
      breakdown.baseDeliveryFee,
      rendasuaHQUser,
      partners
    );
    await this.processPerKmDeliveryFeeCommissions(
      order,
      breakdown.perKmDeliveryFee,
      rendasuaHQUser,
      partners
    );
  }

  /**
   * Waived delivery fee: Rendasua (HQ personal account) funds ONLY the agent's pay.
   *
   * Per component (base / per-km), in this order:
   *   1. HQ `payment` (allowNegative) of the agent share  -> audited as `platform_funded_delivery`
   *   2. agent `deposit` of the same amount (normal delivery commission memo)
   * If 2 fails the HQ debit is reversed (`deposit` back to HQ) and the error is thrown,
   * so nobody is paid from nothing. If 1 fails nobody is paid.
   * Retry safety (until ledger-level idempotency lands, issue #399): a component whose agent
   * credit already exists is skipped, and an un-reversed HQ funding row is not debited twice.
   */
  private async settleWaivedDeliveryAgentPay(
    order: any,
    breakdown: CommissionBreakdown,
    rendasuaHQUser: any
  ): Promise<void> {
    if (!order.assigned_agent?.user_id) return;
    const units: Array<{
      commissionType: 'base_delivery_fee' | 'per_km_delivery_fee';
      label: string;
      amount: number;
    }> = [
      {
        commissionType: 'base_delivery_fee',
        label: 'base',
        amount: this.roundMoney(breakdown.baseDeliveryFee.agent),
      },
      {
        commissionType: 'per_km_delivery_fee',
        label: 'per km',
        amount: this.roundMoney(breakdown.perKmDeliveryFee.agent),
      },
    ];
    for (const unit of units) {
      if (unit.amount <= 0) continue;
      await this.fundAndPayWaivedAgentUnit(order, rendasuaHQUser, unit);
    }
  }

  private async fundAndPayWaivedAgentUnit(
    order: any,
    rendasuaHQUser: any,
    unit: {
      commissionType: 'base_delivery_fee' | 'per_km_delivery_fee';
      label: string;
      amount: number;
    }
  ): Promise<void> {
    const currency = order.currency;
    const agentUserId = order.assigned_agent.user_id;
    const agentAccount = await this.hasuraSystemService.getAccount(
      agentUserId,
      currency
    );
    const hqAccount = await this.hasuraSystemService.getAccount(
      rendasuaHQUser.id,
      currency
    );
    if (!agentAccount?.id || !hqAccount?.id) {
      throw new Error(
        `Waived delivery funding for order ${order.order_number}: agent or HQ account not found`
      );
    }

    const creditMemo = this.commissionDepositMemo(
      order.order_number,
      'agent',
      unit.commissionType
    );
    if (await this.hasAgentCredit(agentAccount.id, order.id, creditMemo)) {
      this.logger.warn(
        `Waived delivery agent pay already credited, skipping: order=${order.order_number} type=${unit.commissionType}`
      );
      return;
    }

    const fundingMemo = `Waived delivery fee funded by platform (agent ${unit.label} pay) - order ${order.order_number}`;
    const reversalMemo = `${fundingMemo} - reversal`;
    const funding = await this.waivedFundingState(
      hqAccount.id,
      order.id,
      fundingMemo,
      reversalMemo
    );
    let fundingTransactionId: string | undefined;
    if (!funding.open) {
      const debit = await this.debitWaivedFunding(
        order,
        hqAccount.id,
        rendasuaHQUser.id,
        unit,
        fundingMemo,
        funding.cycle
      );
      fundingTransactionId = debit;
    }

    const credit = await this.accountsService.registerTransaction({
      accountId: agentAccount.id,
      amount: unit.amount,
      transactionType: 'deposit',
      memo: creditMemo,
      referenceId: order.id,
      idempotencyKey: this.commissionIdempotencyKey(
        order.id,
        agentAccount.id,
        'agent',
        unit.commissionType
      ),
    });
    if (credit?.success && credit.alreadyExists) {
      // The other run won the agent credit and did not post a second HQ debit.
      // This run's debit is the only platform outflow, so it stays.
      this.logger.warn(
        `Waived delivery agent pay already credited (idempotency key), skipping: order=${order.order_number} type=${unit.commissionType}`
      );
      return;
    }
    if (!credit?.success || !credit.transactionId) {
      await this.reverseWaivedFunding(
        order,
        hqAccount.id,
        unit.amount,
        reversalMemo,
        unit.commissionType,
        funding.cycle
      );
      throw new Error(
        `Waived delivery agent credit failed for order ${order.order_number} (${unit.commissionType}); platform funding reversed: ${credit?.error ?? 'unknown error'}`
      );
    }

    try {
      await this.auditCommissionPayout({
        orderId: order.id,
        recipientUserId: agentUserId,
        recipientType: 'agent',
        commissionType: unit.commissionType,
        amount: unit.amount,
        currency,
        accountTransactionId: credit.transactionId,
      });
    } catch (error: any) {
      this.logger.error(
        `Waived delivery agent payout audit failed (non-fatal) order=${order.order_number}: ${error?.message}`
      );
    }
    this.logger.log(
      `Platform funded ${unit.amount} ${currency} waived delivery ${unit.label} pay to agent for order ${order.order_number}` +
        (fundingTransactionId ? '' : ' (funding already recorded)')
    );
    void this.notificationsService.sendWalletCreditPush({
      userId: agentUserId,
      amount: unit.amount,
      currency,
      commissionType: unit.commissionType as WalletCreditCommissionType,
      orderId: order.id,
      orderNumber: order.order_number,
      preferredLanguage: order.assigned_agent?.user?.preferred_language,
    });
    try {
      await this.tryAutoWithdrawAfterCommission({
        order,
        recipientUserId: agentUserId,
        recipientType: 'agent',
        accountId: agentAccount.id,
        amount: unit.amount,
        currency,
      });
    } catch (error: any) {
      this.logger.warn(
        `Auto-withdraw after commission failed (non-fatal): ${error.message}`
      );
    }
  }

  private async reverseWaivedFunding(
    order: any,
    hqAccountId: string,
    amount: number,
    reversalMemo: string,
    commissionType: string,
    cycle: number
  ): Promise<void> {
    const reversal = await this.accountsService.registerTransaction({
      accountId: hqAccountId,
      amount,
      transactionType: 'deposit',
      memo: reversalMemo,
      referenceId: order.id,
      skipCashAdvanceRepayment: true,
      idempotencyKey: this.waivedFundingReversalKey(
        order.id,
        commissionType,
        cycle
      ),
    });
    if (!reversal?.success) {
      this.logger.error(
        `waived_delivery_funding_reversal_failed order=${order.order_number} orderId=${order.id} amount=${amount}: ${reversal?.error ?? 'unknown'} - HQ account is short, manual fix required`
      );
    }
  }

  /** HQ funding is open when a debit has not been reversed. Cycle is the reversal count. */
  private async waivedFundingState(
    hqAccountId: string,
    orderId: string,
    fundingMemo: string,
    reversalMemo: string
  ): Promise<{ open: boolean; cycle: number }> {
    const rows = await this.waivedFundingRows(
      hqAccountId,
      orderId,
      fundingMemo,
      reversalMemo
    );
    const funded = rows.filter((r) => r.memo === fundingMemo).length;
    const reversed = rows.filter((r) => r.memo === reversalMemo).length;
    return { open: funded > reversed, cycle: reversed };
  }

  private async waivedFundingRows(
    hqAccountId: string,
    orderId: string,
    fundingMemo: string,
    reversalMemo: string
  ): Promise<Array<{ memo: string }>> {
    const result = await this.hasuraSystemService.executeQuery(
      `query WaivedFundingRows($accountId: uuid!, $orderId: uuid!, $memos: [String!]!) {
        account_transactions(
          where: {
            account_id: { _eq: $accountId }
            reference_id: { _eq: $orderId }
            memo: { _in: $memos }
          }
        ) { memo }
      }`,
      { accountId: hqAccountId, orderId, memos: [fundingMemo, reversalMemo] }
    );
    return result?.account_transactions ?? [];
  }

  private waivedFundingKey(orderId: string, commissionType: string, cycle: number): string {
    return `waived-funding:${orderId}:${commissionType}:${cycle}`;
  }

  private waivedFundingReversalKey(
    orderId: string,
    commissionType: string,
    cycle: number
  ): string {
    return `waived-funding-reversal:${orderId}:${commissionType}:${cycle}`;
  }

  /** Debit HQ once for this funding cycle. Returns the new transaction id, or undefined when the key already won. */
  private async debitWaivedFunding(
    order: any,
    hqAccountId: string,
    hqUserId: string,
    unit: { commissionType: string; amount: number },
    fundingMemo: string,
    cycle: number
  ): Promise<string | undefined> {
    const debit = await this.accountsService.registerTransaction({
      accountId: hqAccountId,
      amount: unit.amount,
      transactionType: 'payment',
      memo: fundingMemo,
      referenceId: order.id,
      allowNegative: true,
      idempotencyKey: this.waivedFundingKey(order.id, unit.commissionType, cycle),
    });
    if (!debit?.success || (!debit.alreadyExists && !debit.transactionId)) {
      throw new Error(
        `Waived delivery funding failed for order ${order.order_number} (${unit.commissionType}): ${debit?.error ?? 'unknown error'}`
      );
    }
    if (debit.alreadyExists || !debit.transactionId) return undefined;
    await this.auditPlatformFunding(order, hqUserId, unit.amount, debit.transactionId);
    return debit.transactionId;
  }

  /** Agent already received this component (a deposit, or the cash-advance repayment it became). */
  private async hasAgentCredit(
    accountId: string,
    orderId: string,
    memo: string
  ): Promise<boolean> {
    const result = await this.hasuraSystemService.executeQuery(
      `query WaivedAgentCreditExists($accountId: uuid!, $orderId: uuid!, $memos: [String!]!) {
        account_transactions(
          where: {
            account_id: { _eq: $accountId }
            reference_id: { _eq: $orderId }
            memo: { _in: $memos }
          }
          limit: 1
        ) { id }
      }`,
      {
        accountId,
        orderId,
        memos: [memo, `Cash advance repayment - ${memo}`],
      }
    );
    return (result?.account_transactions?.length ?? 0) > 0;
  }

  /** Audit row for the platform subsidy; never breaks settlement (money already moved). */
  private async auditPlatformFunding(
    order: any,
    hqUserId: string,
    amount: number,
    accountTransactionId: string
  ): Promise<void> {
    try {
      await this.auditCommissionPayout({
        orderId: order.id,
        recipientUserId: hqUserId,
        recipientType: 'rendasua',
        commissionType: 'platform_funded_delivery',
        amount,
        currency: order.currency,
        accountTransactionId,
      });
    } catch (error: any) {
      this.logger.error(
        `platform_funded_delivery audit failed order=${order.order_number} orderId=${order.id} amount=${amount}: ${error?.message}`
      );
    }
  }

  private roundMoney(value: number): number {
    return Math.round((Number(value) || 0) * 100) / 100;
  }

  /**
   * Distribute all commissions (item + delivery); use split methods for phased settlement.
   */
  async distributeCommissions(order: any): Promise<void> {
    try {
      this.logger.log(
        `Starting commission distribution for order ${order.order_number}`
      );
      await this.distributeItemCommissions(order);
      await this.distributeDeliveryCommissions(order);
      this.logger.log(
        `Successfully distributed commissions for order ${order.order_number}`
      );
    } catch (error: any) {
      this.logger.error(`Failed to distribute commissions: ${error.message}`);
      throw error;
    }
  }

  /**
   * Get active partners
   */
  async getActivePartners(): Promise<Partners[]> {
    const query = `
      query GetActivePartners {
        partners(where: { is_active: { _eq: true } }) {
          id
          user_id
          company_name
          base_delivery_fee_commission
          per_km_delivery_fee_commission
          item_commission
          is_active
          created_at
          updated_at
        }
      }
    `;

    const response = await this.hasuraSystemService.executeQuery(query);
    return response.partners || [];
  }

  /**
   * Get RendaSua HQ user
   */
  async getRendasuaHQUser(): Promise<any> {
    const query = `
      query GetRendasuaHQUser {
        users(where: { email: { _eq: "hq@rendasua.com" } }) {
          id
          first_name
          last_name
          email
          phone_number
        }
      }
    `;

    const response = await this.hasuraSystemService.executeQuery(query);
    return response.users?.[0] || null;
  }

  /**
   * Item commission rate for the free-delivery waiver.
   * With the ordered location, this is the same location-aware rate checkout snapshots.
   * Without it, fall back to the business primary active location's restaurant flag and
   * the delivery country, so an Africa shop keeps its market rate (7%) instead of the
   * null-country default (12%). DB-configured overrides still apply.
   */
  async resolveDeliveryWaiverCommission(params: {
    businessLocationId?: string | null;
    businessId?: string | null;
    countryCode?: string | null;
    /** Rate already resolved at checkout for the same location; reused as is. */
    resolvedCheckoutCommission?: {
      commissionRateBps: number;
      promoApplied: boolean;
    } | null;
  }): Promise<{ commissionRateBps: number; promoApplied: boolean }> {
    if (params.businessLocationId) {
      if (params.resolvedCheckoutCommission) {
        return params.resolvedCheckoutCommission;
      }
      return this.resolveCheckoutCommission({
        businessLocationId: params.businessLocationId,
        businessId: params.businessId ?? null,
        fulfillment: 'delivery',
      });
    }

    let isRestaurant = false;
    if (params.businessId) {
      const result = await this.hasuraSystemService.executeQuery(
        `query BusinessPrimaryLocationRestaurant($id: uuid!) {
          businesses_by_pk(id: $id) {
            business_locations(
              where: { is_active: { _eq: true } }
              order_by: { is_primary: desc }
              limit: 1
            ) {
              is_restaurant
            }
          }
        }`,
        { id: params.businessId }
      );
      isRestaurant =
        result?.businesses_by_pk?.business_locations?.[0]?.is_restaurant ===
        true;
    }
    const countryCode = params.countryCode ?? null;
    const percent = this.commissionConfigService
      ? await this.commissionConfigService.getCommissionPercentForLocation({
          countryCode,
          isRestaurant,
        })
      : getItemCommissionPercent({
          country: countryCode,
          isRestaurant,
          fulfillment: 'delivery',
        });
    // 0% launch promo ended for all businesses (Samuel, 2026-12-19).
    return { commissionRateBps: commissionPercentToBps(percent), promoApplied: false };
  }

  /**
   * Configurable item commission percent (restaurant vs shop, by country) for a location.
   * One location query; does not read the agent delivery-commission configs.
   * A missing location keeps the previous null-country, non-restaurant default.
   */
  private async resolveItemCommissionPercent(
    businessLocationId: string | null | undefined,
    fulfillment: string | null
  ): Promise<number> {
    if (!businessLocationId) {
      return this.commissionConfigService
        ? await this.commissionConfigService.getCommissionPercentForLocation({
            countryCode: null,
            isRestaurant: false,
          })
        : getItemCommissionPercent({ fulfillment });
    }
    const locQuery = `
      query GetBusinessLocationCommissionContext($id: uuid!) {
        business_locations_by_pk(id: $id) {
          is_restaurant
          address { country }
          business {
            id
            business_locations(
              where: { is_active: { _eq: true } }
              order_by: { is_primary: desc }
            ) {
              address { country }
            }
            business_addresses {
              address { country }
            }
          }
        }
      }
    `;
    const locResponse = await this.hasuraSystemService.executeQuery(locQuery, {
      id: businessLocationId,
    });
    const location = locResponse.business_locations_by_pk;
    const isRestaurant = location?.is_restaurant === true;
    const business = location?.business;
    let countryCode: string | null = location?.address?.country ?? null;
    if (!countryCode) {
      for (const loc of business?.business_locations ?? []) {
        if (loc?.address?.country) {
          countryCode = loc.address.country;
          break;
        }
      }
    }
    if (!countryCode) {
      for (const row of business?.business_addresses ?? []) {
        if (row?.address?.country) {
          countryCode = row.address.country;
          break;
        }
      }
    }
    return this.commissionConfigService
      ? await this.commissionConfigService.getCommissionPercentForLocation({
          countryCode,
          isRestaurant,
        })
      : getItemCommissionPercent({
          country: countryCode,
          isRestaurant,
          fulfillment,
        });
  }

  /**
   * Get commission configurations.
   * Item commission is derived from businesses.account_type via the centralized helper.
   * Delivery-fee commissions continue to come from application_configurations.
   */
  async getCommissionConfigs(
    businessLocationId?: string | null,
    fulfillment: string | null = 'delivery'
  ): Promise<CommissionConfig> {
    const deliveryQuery = `
      query GetDeliveryCommissionConfigs {
        application_configurations(
          where: {
            config_key: { _in: [
              "unverified_agent_base_delivery_commission",
              "verified_agent_base_delivery_commission",
              "unverified_agent_per_km_delivery_commission",
              "verified_agent_per_km_delivery_commission"
            ]}
          }
        ) {
          config_key
          number_value
        }
      }
    `;

    const response = await this.hasuraSystemService.executeQuery(deliveryQuery);
    const configs = response.application_configurations || [];

    const configMap = configs.reduce((acc: any, config: any) => {
      acc[config.config_key] = config.number_value;
      return acc;
    }, {});

    const rendasuaItemCommissionPercentage =
      await this.resolveItemCommissionPercent(businessLocationId, fulfillment);

    return {
      rendasuaItemCommissionPercentage,
      unverifiedAgentBaseDeliveryCommission:
        configMap.unverified_agent_base_delivery_commission || 80.0,
      verifiedAgentBaseDeliveryCommission:
        configMap.verified_agent_base_delivery_commission || 80.0,
      unverifiedAgentPerKmDeliveryCommission:
        configMap.unverified_agent_per_km_delivery_commission || 80.0,
      verifiedAgentPerKmDeliveryCommission:
        configMap.verified_agent_per_km_delivery_commission || 80.0,
    };
  }

  /** Agent and partner shares stay; uncollected delivery fee is not platform revenue. */
  private withoutCollectedDeliveryRevenue(
    breakdown: { agent: number; partner: number; rendasua: number },
    deliveryFeeWaived: boolean
  ): { agent: number; partner: number; rendasua: number } {
    if (!deliveryFeeWaived) return breakdown;
    return { ...breakdown, rendasua: 0 };
  }

  /**
   * Calculate base delivery fee commission breakdown
   */
  private calculateBaseDeliveryFeeCommissions(
    baseDeliveryFee: number,
    isAgentVerified: boolean,
    config: CommissionConfig,
    partners: Partners[],
    firstOrderDeliveryFeePromo = false,
    currency?: string | null
  ): { agent: number; partner: number; rendasua: number } {
    const feeMinor = Math.max(0, toMinor(baseDeliveryFee || 0, currency));
    const partnerMinor = partners.reduce(
      (sum, partner) =>
        sum + percentOfMinor(feeMinor, partner.base_delivery_fee_commission),
      0
    );
    if (firstOrderDeliveryFeePromo) {
      return {
        agent: fromMinor(Math.max(0, feeMinor - partnerMinor), currency),
        partner: fromMinor(partnerMinor, currency),
        rendasua: 0,
      };
    }

    const agentCommission = isAgentVerified
      ? config.verifiedAgentBaseDeliveryCommission
      : config.unverifiedAgentBaseDeliveryCommission;
    return this.splitDeliveryFee(feeMinor, agentCommission, partnerMinor, currency);
  }

  /**
   * Agent and partner shares are rounded to minor units (half-up); the platform
   * gets the exact remainder, so agent + partner + rendasua === fee.
   */
  private splitDeliveryFee(
    feeMinor: number,
    agentPercent: number,
    partnerMinor: number,
    currency?: string | null
  ): { agent: number; partner: number; rendasua: number } {
    const agentMinor = percentOfMinor(feeMinor, agentPercent);
    return {
      agent: fromMinor(agentMinor, currency),
      partner: fromMinor(partnerMinor, currency),
      rendasua: fromMinor(feeMinor - agentMinor - partnerMinor, currency),
    };
  }

  /**
   * Calculate per-km delivery fee commission breakdown
   */
  private calculatePerKmDeliveryFeeCommissions(
    perKmDeliveryFee: number,
    isAgentVerified: boolean,
    config: CommissionConfig,
    partners: Partners[],
    currency?: string | null
  ): { agent: number; partner: number; rendasua: number } {
    const agentCommission = isAgentVerified
      ? config.verifiedAgentPerKmDeliveryCommission
      : config.unverifiedAgentPerKmDeliveryCommission;
    const feeMinor = Math.max(0, toMinor(perKmDeliveryFee || 0, currency));
    const partnerMinor = partners.reduce(
      (sum, partner) =>
        sum + percentOfMinor(feeMinor, partner.per_km_delivery_fee_commission),
      0
    );
    return this.splitDeliveryFee(feeMinor, agentCommission, partnerMinor, currency);
  }

  /** One partner's share of a delivery fee, same rounding as the breakdown. */
  private partnerDeliveryShare(
    fee: number,
    partnerPercent: number,
    currency?: string | null
  ): number {
    const feeMinor = Math.max(0, toMinor(fee || 0, currency));
    return fromMinor(percentOfMinor(feeMinor, partnerPercent), currency);
  }

  /**
   * Item-side split in minor units. The merchant share is rounded half-up; the
   * platform total is the exact remainder (merchant + platform === subtotal).
   * Partners take a rounded cut of the platform total and the platform keeps the rest.
   */
  private splitItemSubtotal(
    subtotal: number,
    rendasuaItemCommissionPercentage: number,
    partners: Partners[],
    currency?: string | null
  ): {
    business: number;
    rendasuaTotal: number;
    partner: number;
    rendasua: number;
    partnerShares: { partner: Partners; amount: number }[];
  } {
    const subtotalMinor = Math.max(0, toMinor(subtotal || 0, currency));
    const pct = Number(rendasuaItemCommissionPercentage) || 0;
    const businessMinor = percentOfMinor(subtotalMinor, 100 - pct);
    const rendasuaTotalMinor = subtotalMinor - businessMinor;
    const shares = partners.map((partner) => ({
      partner,
      minor: percentOfMinor(rendasuaTotalMinor, partner.item_commission),
    }));
    const partnerMinor = shares.reduce((sum, s) => sum + s.minor, 0);
    return {
      business: fromMinor(businessMinor, currency),
      rendasuaTotal: fromMinor(rendasuaTotalMinor, currency),
      partner: fromMinor(partnerMinor, currency),
      rendasua: fromMinor(rendasuaTotalMinor - partnerMinor, currency),
      partnerShares: shares.map((s) => ({
        partner: s.partner,
        amount: fromMinor(s.minor, currency),
      })),
    };
  }

  /**
   * Calculate item commission breakdown (on RendaSua's portion)
   */
  private calculateItemCommission(
    subtotal: number,
    rendasuaItemCommissionPercentage: number,
    partners: Partners[],
    currency?: string | null
  ): { partner: number; rendasua: number } {
    const split = this.splitItemSubtotal(
      subtotal,
      rendasuaItemCommissionPercentage,
      partners,
      currency
    );
    return { partner: split.partner, rendasua: split.rendasua };
  }

  /**
   * Calculate order subtotal breakdown
   */
  private calculateOrderSubtotalBreakdown(
    subtotal: number,
    rendasuaItemCommissionPercentage: number,
    currency?: string | null
  ): { business: number; rendasua: number } {
    const split = this.splitItemSubtotal(
      subtotal,
      rendasuaItemCommissionPercentage,
      [],
      currency
    );
    return { business: split.business, rendasua: split.rendasuaTotal };
  }

  /**
   * Process base delivery fee commissions
   */
  private async processBaseDeliveryFeeCommissions(
    order: any,
    breakdown: { agent: number; partner: number; rendasua: number },
    rendasuaHQUser: any,
    partners: Partners[]
  ): Promise<void> {
    // Pay agent
    if (order.assigned_agent && breakdown.agent > 0) {
      await this.payCommission(
        order,
        order.assigned_agent.user_id,
        'agent',
        'base_delivery_fee',
        breakdown.agent,
        order.currency
      );
    }

    // Pay partners
    for (const partner of partners) {
      const partnerAmount = this.partnerDeliveryShare(
        order.base_delivery_fee,
        partner.base_delivery_fee_commission,
        order.currency
      );
      if (partnerAmount > 0) {
        await this.payCommission(
          order,
          partner.user_id,
          'partner',
          'base_delivery_fee',
          partnerAmount,
          order.currency,
          partner.base_delivery_fee_commission
        );
      }
    }

    // Pay RendaSua HQ
    if (breakdown.rendasua > 0) {
      await this.payCommission(
        order,
        rendasuaHQUser.id,
        'rendasua',
        'base_delivery_fee',
        breakdown.rendasua,
        order.currency
      );
    }
  }

  /**
   * Process per-km delivery fee commissions
   */
  private async processPerKmDeliveryFeeCommissions(
    order: any,
    breakdown: { agent: number; partner: number; rendasua: number },
    rendasuaHQUser: any,
    partners: Partners[]
  ): Promise<void> {
    // Pay agent
    if (order.assigned_agent && breakdown.agent > 0) {
      await this.payCommission(
        order,
        order.assigned_agent.user_id,
        'agent',
        'per_km_delivery_fee',
        breakdown.agent,
        order.currency
      );
    }

    // Pay partners
    for (const partner of partners) {
      const partnerAmount = this.partnerDeliveryShare(
        order.per_km_delivery_fee,
        partner.per_km_delivery_fee_commission,
        order.currency
      );
      if (partnerAmount > 0) {
        await this.payCommission(
          order,
          partner.user_id,
          'partner',
          'per_km_delivery_fee',
          partnerAmount,
          order.currency,
          partner.per_km_delivery_fee_commission
        );
      }
    }

    // Pay RendaSua HQ
    if (breakdown.rendasua > 0) {
      await this.payCommission(
        order,
        rendasuaHQUser.id,
        'rendasua',
        'per_km_delivery_fee',
        breakdown.rendasua,
        order.currency
      );
    }
  }

  /**
   * Process item commissions (uses location commission % from breakdown calculation).
   */
  private async processItemCommissions(
    order: any,
    breakdown: { partner: number; rendasua: number },
    rendasuaHQUser: any,
    partners: Partners[],
    forceZeroItemCommission = false
  ): Promise<void> {
    if (forceZeroItemCommission) {
      return;
    }
    const businessLocationId =
      order.business_location_id ?? order.business_location?.id ?? null;
    const config = await this.getCommissionConfigs(businessLocationId);
    const split = this.splitItemSubtotal(
      order.subtotal,
      config.rendasuaItemCommissionPercentage,
      partners,
      order.currency
    );

    for (const { partner, amount: partnerAmount } of split.partnerShares) {
      if (partnerAmount > 0) {
        await this.payCommission(
          order,
          partner.user_id,
          'partner',
          'item_sale',
          partnerAmount,
          order.currency,
          partner.item_commission
        );
      }
    }

    if (breakdown.rendasua > 0) {
      await this.payCommission(
        order,
        rendasuaHQUser.id,
        'rendasua',
        'item_sale',
        breakdown.rendasua,
        order.currency
      );
    }
  }

  /**
   * Process order subtotal payment to the business_location account (not legacy business user account).
   */
  private async processOrderSubtotalPayment(
    order: any,
    breakdown: { business: number; rendasua: number }
  ): Promise<void> {
    if (breakdown.business <= 0) return;
    const businessLocationId = order.business_location_id ?? order.business_location?.id ?? null;
    const userId = order.business?.user_id;
    if (!userId) return;
    await this.payCommission(
      order,
      userId,
      'business',
      'order_subtotal',
      breakdown.business,
      order.currency,
      undefined,
      businessLocationId
    );
  }

  /**
   * Pay commission to a recipient.
   * When recipientType is 'business' and businessLocationId is set, credits the location-scoped account.
   */
  private async payCommission(
    order: any,
    recipientUserId: string,
    recipientType: 'partner' | 'rendasua' | 'agent' | 'business',
    commissionType:
      | 'base_delivery_fee'
      | 'per_km_delivery_fee'
      | 'item_sale'
      | 'order_subtotal'
      | 'service_fee',
    amount: number,
    currency: string,
    commissionPercentage?: number,
    businessLocationId?: string | null
  ): Promise<void> {
    // Ledger stores DECIMAL(18,2) and Stripe moves minor units: credit exactly
    // what can later be paid out (2 decimals, 0 for XAF/XOF).
    amount = roundToMinor(amount, currency);
    if (!(amount > 0)) return;
    try {
      const account = await this.hasuraSystemService.getAccount(
        recipientUserId,
        currency,
        businessLocationId ?? undefined
      );
      if (!account) {
        throw new Error(
          `Account not found for user ${recipientUserId} with currency ${currency}`
        );
      }

      const memo = this.commissionDepositMemo(
        order.order_number,
        recipientType,
        commissionType
      );

      // A retried settlement must not pay the same recipient twice: the ledger
      // row (account + deposit + order + deterministic memo) is the source of truth.
      if (await this.hasCommissionDeposit(account.id, order.id, memo)) {
        this.logger.warn(
          `Commission already deposited, skipping: order=${order.order_number} recipient=${recipientType} type=${commissionType}`
        );
        return;
      }

      // Create account transaction
      const transaction = await this.accountsService.registerTransaction({
        accountId: account.id,
        amount: amount,
        transactionType: 'deposit',
        memo,
        referenceId: order.id,
        // DB-enforced once-only (account_transactions_idempotency_key_key): the read
        // above is only a fast path, this closes the read-then-insert race.
        idempotencyKey: this.commissionIdempotencyKey(
          order.id,
          account.id,
          recipientType,
          commissionType
        ),
      });

      if (transaction?.success && transaction.alreadyExists) {
        this.logger.warn(
          `Commission already deposited (idempotency key), skipping: order=${order.order_number} recipient=${recipientType} type=${commissionType}`
        );
        return;
      }

      if (!transaction?.success || !transaction.transactionId) {
        throw new Error(
          `Commission deposit failed for ${recipientType}/${commissionType} on order ${order.order_number}: ${transaction?.error ?? 'unknown error'}`
        );
      }

      // Record commission payout audit
      if (transaction.transactionId) {
        await this.auditCommissionPayout({
          orderId: order.id,
          recipientUserId,
          recipientType,
          commissionType,
          amount,
          currency,
          commissionPercentage,
          accountTransactionId: transaction.transactionId,
        });
      }

      this.logger.log(
        `Paid ${amount} ${currency} commission to ${recipientType} for order ${order.order_number}`
      );

      if (
        transaction.success &&
        transaction.transactionId &&
        (recipientType === 'agent' || recipientType === 'business')
      ) {
        void this.notificationsService.sendWalletCreditPush({
          userId: recipientUserId,
          amount,
          currency,
          commissionType: commissionType as WalletCreditCommissionType,
          orderId: order.id,
          orderNumber: order.order_number,
          preferredLanguage: this.preferredLanguageForCommissionRecipient(
            order,
            recipientType,
            recipientUserId
          ),
        });
      }

      if (transaction.success && transaction.transactionId) {
        try {
          await this.tryAutoWithdrawAfterCommission({
            order,
            recipientUserId,
            recipientType,
            accountId: account.id,
            amount,
            currency,
            businessLocationId,
          });
        } catch (error: any) {
          this.logger.warn(
            `Auto-withdraw after commission failed (non-fatal): ${error.message}`
          );
        }
      }
    } catch (error: any) {
      this.logger.error(
        `Failed to pay commission to ${recipientType}: ${error.message}`
      );
      throw error;
    }
  }

  private commissionIdempotencyKey(
    orderId: string,
    accountId: string,
    recipientType: string,
    commissionType: string
  ): string {
    return `commission:${orderId}:${accountId}:${recipientType}:${commissionType}`;
  }

  /** True when this account already received this order's commission deposit (same memo). */
  private async hasCommissionDeposit(
    accountId: string,
    orderId: string,
    memo: string
  ): Promise<boolean> {
    const result = await this.hasuraSystemService.executeQuery(
      `query CommissionDepositExists(
        $accountId: uuid!
        $orderId: uuid!
        $memo: String!
      ) {
        account_transactions(
          where: {
            account_id: { _eq: $accountId }
            transaction_type: { _eq: deposit }
            reference_id: { _eq: $orderId }
            memo: { _eq: $memo }
          }
          limit: 1
        ) { id }
      }`,
      { accountId, orderId, memo }
    );
    return (result?.account_transactions?.length ?? 0) > 0;
  }

  /** Human-readable wallet memo — merchant cut is settlement, not “commission”. */
  private commissionDepositMemo(
    orderNumber: string,
    recipientType: 'partner' | 'rendasua' | 'agent' | 'business',
    commissionType:
      | 'base_delivery_fee'
      | 'per_km_delivery_fee'
      | 'item_sale'
      | 'order_subtotal'
      | 'service_fee'
  ): string {
    const labels: Record<string, string> = {
      'business:order_subtotal': `Merchant earnings for order ${orderNumber} (after platform commission)`,
      'rendasua:item_sale': `Platform commission for order ${orderNumber}`,
      'rendasua:service_fee': `Service fee for order ${orderNumber}`,
      'partner:item_sale': `Partner share of platform commission for order ${orderNumber}`,
      'base_delivery_fee': `Delivery commission (base) for order ${orderNumber} (${recipientType})`,
      'per_km_delivery_fee': `Delivery commission (per km) for order ${orderNumber} (${recipientType})`,
    };
    return (
      labels[`${recipientType}:${commissionType}`] ??
      labels[commissionType] ??
      `Commission payment for order ${orderNumber} (${commissionType})`
    );
  }

  private preferredLanguageForCommissionRecipient(
    order: any,
    recipientType: 'agent' | 'business',
    recipientUserId: string
  ): string | undefined {
    if (recipientType === 'business') {
      return (
        order.business?.user?.preferred_language ??
        order.business_location?.business?.user?.preferred_language
      );
    }
    if (
      recipientType === 'agent' &&
      order.assigned_agent?.user_id === recipientUserId
    ) {
      return order.assigned_agent?.user?.preferred_language;
    }
    return undefined;
  }

  private async tryAutoWithdrawAfterCommission(ctx: {
    order: any;
    recipientUserId: string;
    recipientType: 'partner' | 'rendasua' | 'agent' | 'business';
    accountId: string;
    amount: number;
    currency: string;
    businessLocationId?: string | null;
  }): Promise<void> {
    if (ctx.amount <= 0) return;

    const eligibility = await this.resolveAutoWithdrawEligibility(ctx);
    if (!eligibility) return;

    if (eligibility.rail === 'stripe') {
      await this.payoutStripeCommission(ctx);
      return;
    }

    if (!eligibility.phone) return;
    await this.giveChangePayoutService.executeGiveChangePayout(
      {
        amount: ctx.amount,
        currency: ctx.currency,
        description: `Comm order ${ctx.order.order_number}`,
        customerPhone: eligibility.phone,
        accountId: ctx.accountId,
        mtnUserId: ctx.recipientUserId,
        withdrawalMemoPrefix: 'Auto payout',
      },
      { throwOnWithdrawalFailure: false }
    );
  }

  /**
   * Sweep the wallet's whole available balance (not just this credit) to the
   * Connect account, so balances stuck by an earlier failed payout go out too.
   */
  private async payoutStripeCommission(ctx: {
    order: any;
    recipientUserId: string;
    recipientType: string;
    accountId: string;
    amount: number;
    currency: string;
  }): Promise<void> {
    // Location wallets only hold merchant earnings, so the whole balance is swept.
    // Agents keep paying out just this credit (their wallet can hold client funds).
    if (this.autoPayout && ctx.recipientType === 'business') {
      const swept = await this.autoPayout.sweepAccount(
        {
          accountId: ctx.accountId,
          userId: ctx.recipientUserId,
          currency: ctx.currency,
          orderNumber: ctx.order.order_number,
        },
        'commission'
      );
      if (swept.status !== 'failed') return;
      this.logger.error(
        `stripe_auto_payout_failed order=${ctx.order.order_number} recipient=${ctx.recipientType} user=${ctx.recipientUserId} amount=${swept.amount ?? ctx.amount} ${ctx.currency} error=${swept.reason ?? 'unknown'}`
      );
      return;
    }
    const result = await this.stripePayoutService.executePayout(
      {
        amount: ctx.amount,
        currency: ctx.currency,
        accountId: ctx.accountId,
        userId: ctx.recipientUserId,
        description: `Comm order ${ctx.order.order_number}`,
        withdrawalMemoPrefix: 'Auto payout',
      },
      { throwOnFailure: false }
    );
    if (result.success) return;
    this.logger.error(
      `stripe_auto_payout_failed order=${ctx.order.order_number} recipient=${ctx.recipientType} user=${ctx.recipientUserId} amount=${ctx.amount} ${ctx.currency} error=${result.error ?? 'unknown'}`
    );
  }

  private async resolveAutoWithdrawEligibility(ctx: {
    recipientUserId: string;
    recipientType: 'partner' | 'rendasua' | 'agent' | 'business';
    businessLocationId?: string | null;
  }): Promise<{ phone: string; rail: PaymentRail } | null> {
    let phone: string | null = null;

    if (ctx.recipientType === 'business' && ctx.businessLocationId) {
      const loc = await this.getLocationAutoWithdraw(ctx.businessLocationId);
      if (!loc || loc.auto_withdraw_commissions === false) return null;
      phone = (loc.phone ?? '').trim();
    } else if (ctx.recipientType === 'agent') {
      const ag = await this.getAgentAutoWithdraw(ctx.recipientUserId);
      if (!ag || ag.auto_withdraw_commissions !== true) return null;
      phone = (ag.phone ?? '').trim();
    } else {
      return null;
    }

    const rail = await this.paymentRoutingService.resolveRailForUser(
      ctx.recipientUserId
    );
    // Stripe-enabled countries pay out to the connected account, so no phone is
    // required. Mobile-money rails still need a valid phone for the payout.
    if (rail !== 'stripe' && !phone) return null;

    return { phone, rail };
  }

  private async getLocationAutoWithdraw(
    locationId: string
  ): Promise<{ auto_withdraw_commissions: boolean; phone?: string | null } | null> {
    const query = `
      query LocAutoWithdraw($id: uuid!) {
        business_locations_by_pk(id: $id) {
          auto_withdraw_commissions
          phone
          mobile_payment_phone { phone_e164 is_verified }
        }
      }
    `;
    const res = await this.hasuraSystemService.executeQuery(query, {
      id: locationId,
    });
    const row = res.business_locations_by_pk;
    if (!row) return null;
    const registryPhone =
      row.mobile_payment_phone?.is_verified === true
        ? row.mobile_payment_phone.phone_e164
        : null;
    // Hold earnings safely in the location wallet until a Mobile Money payout
    // phone is confirmed — never auto-withdraw to an unconfirmed location phone.
    return {
      auto_withdraw_commissions: row.auto_withdraw_commissions,
      phone: registryPhone,
    };
  }

  private async getAgentAutoWithdraw(
    userId: string
  ): Promise<{ auto_withdraw_commissions: boolean; phone?: string | null } | null> {
    const query = `
      query AgentAutoWithdraw($uid: uuid!) {
        agents(where: { user_id: { _eq: $uid } }, limit: 1) {
          auto_withdraw_commissions
          mobile_payment_phone { phone_e164 is_verified }
          user { phone_number }
        }
      }
    `;
    const res = await this.hasuraSystemService.executeQuery(query, {
      uid: userId,
    });
    const row = res.agents?.[0];
    if (!row) return null;
    const registryPhone =
      row.mobile_payment_phone?.is_verified === true
        ? row.mobile_payment_phone.phone_e164
        : null;
    return {
      auto_withdraw_commissions: Boolean(row.auto_withdraw_commissions),
      phone: registryPhone ?? row.user?.phone_number,
    };
  }

  /**
   * Record commission payout in audit table
   */
  private async auditCommissionPayout(payout: {
    orderId: string;
    recipientUserId: string;
    recipientType: string;
    commissionType: string;
    amount: number;
    currency: string;
    commissionPercentage?: number;
    accountTransactionId: string;
  }): Promise<void> {
    const mutation = `
      mutation InsertCommissionPayout($payout: commission_payouts_insert_input!) {
        insert_commission_payouts_one(object: $payout) {
          id
        }
      }
    `;

    const variables = {
      payout: {
        order_id: payout.orderId,
        recipient_user_id: payout.recipientUserId,
        recipient_type: payout.recipientType,
        commission_type: payout.commissionType,
        amount: payout.amount,
        currency: payout.currency,
        commission_percentage: payout.commissionPercentage,
        account_transaction_id: payout.accountTransactionId,
      },
    };

    await this.hasuraSystemService.executeMutation(mutation, variables);
  }
}

function completedPortfolioOrderQuery(): string {
  return `
    query CompletedPortfolioOrder($orderId: uuid!) {
      orders_by_pk(id: $orderId) {
        id
        business_id
        business_location_id
        currency
        subtotal
        current_status
        completed_at
        pricing_version
        merchant_items_subtotal
        commission_amount
        commission_rate_bps
        delivery_fee_waived
        base_delivery_fee
        per_km_delivery_fee
        first_order_base_delivery_discount_amount
        client { user_id }
      }
    }
  `;
}
