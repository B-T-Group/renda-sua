import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import {
  AGENT_CASH_OWED_LIMIT_EXCEEDED,
  agentCashOwedLimitConfigKey,
  cashAtDeliveryMaxOrderAmountConfigKey,
  CashAtDeliveryBreakdown,
  defaultAgentCashOwedLimit,
  defaultCashAtDeliveryMaxOrderAmount,
} from './cash-at-delivery.util';

export type AgentCashLedgerEntryType =
  | 'delivery_owed'
  | 'remittance_received'
  | 'refusal_reimbursement'
  | 'mobile_payment_credit'
  | 'reimbursement_paid'
  | 'manual_adjustment';

export interface AgentCashBalanceView {
  agent_id: string;
  currency: string;
  owed_balance: number;
  owed_limit: number;
  blocked: boolean;
  reimbursement_due: number;
  updated_at: string | null;
}

export interface AgentCashLedgerRow {
  id: string;
  agent_id: string;
  order_id: string | null;
  currency: string;
  entry_type: AgentCashLedgerEntryType;
  amount: number;
  client_cash_collected: number | null;
  merchant_cash_paid: number | null;
  agent_delivery_pay: number | null;
  rendasua_commission: number | null;
  rendasua_service_fee: number | null;
  rendasua_delivery_share: number | null;
  platform_tax_amount: number | null;
  idempotency_key: string;
  reference: string | null;
  notes: string | null;
  recorded_by_user_id: string | null;
  created_at: string;
  order?: { id: string; order_number: string } | null;
}

@Injectable()
export class AgentCashLedgerService {
  private readonly logger = new Logger(AgentCashLedgerService.name);

  constructor(private readonly hasuraSystemService: HasuraSystemService) {}

  async getOwedLimit(currency: string): Promise<number> {
    const code = String(currency || 'XAF').trim().toUpperCase();
    const specificKey = agentCashOwedLimitConfigKey(code);
    try {
      const res = await this.hasuraSystemService.executeQuery<{
        application_configurations: Array<{
          config_key: string;
          number_value: number | string | null;
        }>;
      }>(
        `query GetAgentCashOwedLimit($keys: [String!]!) {
          application_configurations(
            where: {
              config_key: { _in: $keys }
              status: { _eq: "active" }
            }
          ) {
            config_key
            number_value
          }
        }`,
        { keys: [specificKey, 'agent_cash_owed_limit'] }
      );
      const rows = res?.application_configurations ?? [];
      const specific = rows.find((r) => r.config_key === specificKey);
      const fallback = rows.find((r) => r.config_key === 'agent_cash_owed_limit');
      const val = Number(specific?.number_value ?? fallback?.number_value);
      if (Number.isFinite(val) && val > 0) return val;
    } catch (error) {
      this.logger.warn(
        `Failed to read owed limit config for ${code}, using default: ${error instanceof Error ? error.message : String(error)}`
      );
    }
    return defaultAgentCashOwedLimit(code);
  }

  /**
   * Configurable maximum client-payable order total for Cash at Delivery.
   * Lookup precedence in application_configurations:
   *   1. country-specific currency key (config_key = cash_at_delivery_max_order_amount_<cur>, country_code = <CC>)
   *   2. country-specific generic key  (config_key = cash_at_delivery_max_order_amount, country_code = <CC>)
   *   3. global currency key           (config_key = cash_at_delivery_max_order_amount_<cur>, country_code IS NULL)
   *   4. global generic key            (config_key = cash_at_delivery_max_order_amount, country_code IS NULL)
   *   5. currency default (e.g. 25 000 XAF / 150 CAD)
   */
  async getMaxOrderAmount(
    currency: string,
    countryCode?: string | null
  ): Promise<number> {
    const code = String(currency || 'XAF').trim().toUpperCase();
    const cc = countryCode ? String(countryCode).trim().toUpperCase() : null;
    const specificKey = cashAtDeliveryMaxOrderAmountConfigKey(code);
    const genericKey = 'cash_at_delivery_max_order_amount';
    try {
      const res = await this.hasuraSystemService.executeQuery<{
        application_configurations: Array<{
          config_key: string;
          country_code: string | null;
          number_value: number | string | null;
        }>;
      }>(
        `query GetCashAtDeliveryMaxOrderAmount($keys: [String!]!) {
          application_configurations(
            where: {
              config_key: { _in: $keys }
              status: { _eq: "active" }
            }
          ) {
            config_key
            country_code
            number_value
          }
        }`,
        { keys: [specificKey, genericKey] }
      );
      const rows = res?.application_configurations ?? [];
      const pick = (key: string, targetCountry: string | null) =>
        rows.find(
          (r) =>
            r.config_key === key &&
            (targetCountry == null
              ? r.country_code == null
              : String(r.country_code ?? '').trim().toUpperCase() === targetCountry)
        );

      const candidate =
        (cc ? pick(specificKey, cc) : undefined) ??
        (cc ? pick(genericKey, cc) : undefined) ??
        pick(specificKey, null) ??
        pick(genericKey, null);

      const val = Number(candidate?.number_value);
      if (Number.isFinite(val) && val > 0) return val;
    } catch (error) {
      this.logger.warn(
        `Failed to read Cash at Delivery max order amount for ${code}/${cc ?? 'global'}, using default: ${error instanceof Error ? error.message : String(error)}`
      );
    }
    return defaultCashAtDeliveryMaxOrderAmount(code);
  }

  async getAgentBalance(agentId: string, currency: string): Promise<AgentCashBalanceView> {
    const code = String(currency || 'XAF').trim().toUpperCase();
    const [res, limit] = await Promise.all([
      this.hasuraSystemService.executeQuery<{
        agent_cash_balances_by_pk: {
          agent_id: string;
          currency: string;
          owed_balance: number | string;
          updated_at: string;
        } | null;
      }>(
        `query GetAgentCashBalance($agentId: uuid!, $currency: String!) {
          agent_cash_balances_by_pk(agent_id: $agentId, currency: $currency) {
            agent_id
            currency
            owed_balance
            updated_at
          }
        }`,
        { agentId, currency: code }
      ),
      this.getOwedLimit(code),
    ]);

    const row = res?.agent_cash_balances_by_pk;
    const owed = Number(row?.owed_balance ?? 0);
    return {
      agent_id: agentId,
      currency: code,
      owed_balance: owed,
      owed_limit: limit,
      blocked: owed >= limit,
      reimbursement_due: owed < 0 ? Math.abs(owed) : 0,
      updated_at: row?.updated_at ?? null,
    };
  }

  async getAgentBalances(agentId: string): Promise<AgentCashBalanceView[]> {
    const res = await this.hasuraSystemService.executeQuery<{
      agent_cash_balances: Array<{
        agent_id: string;
        currency: string;
        owed_balance: number | string;
        updated_at: string;
      }>;
    }>(
      `query GetAllAgentCashBalances($agentId: uuid!) {
        agent_cash_balances(
          where: { agent_id: { _eq: $agentId } }
          order_by: { updated_at: desc }
        ) {
          agent_id
          currency
          owed_balance
          updated_at
        }
      }`,
      { agentId }
    );
    const rows = res?.agent_cash_balances ?? [];
    return Promise.all(
      rows.map(async (row) => {
        const limit = await this.getOwedLimit(row.currency);
        const owed = Number(row.owed_balance ?? 0);
        return {
          agent_id: row.agent_id,
          currency: row.currency,
          owed_balance: owed,
          owed_limit: limit,
          blocked: owed >= limit,
          reimbursement_due: owed < 0 ? Math.abs(owed) : 0,
          updated_at: row.updated_at ?? null,
        };
      })
    );
  }

  /**
   * Single batched indexed query to find which candidate internal agents have
   * reached or exceeded the cash owed limit for a currency.
   */
  async getBlockedAgentIds(agentIds: string[], currency: string): Promise<Set<string>> {
    if (agentIds.length === 0) return new Set();
    const code = String(currency || 'XAF').trim().toUpperCase();
    const limit = await this.getOwedLimit(code);
    const res = await this.hasuraSystemService.executeQuery<{
      agent_cash_balances: Array<{
        agent_id: string;
        owed_balance: number | string;
      }>;
    }>(
      `query GetBlockedCashAgents($agentIds: [uuid!]!, $currency: String!, $limit: numeric!) {
        agent_cash_balances(
          where: {
            agent_id: { _in: $agentIds }
            currency: { _eq: $currency }
            owed_balance: { _gte: $limit }
          }
        ) {
          agent_id
          owed_balance
        }
      }`,
      { agentIds, currency: code, limit }
    );
    return new Set((res?.agent_cash_balances ?? []).map((r) => r.agent_id));
  }

  /**
   * Race-safe check before an internal agent claims or accepts a Cash at Delivery order.
   */
  async assertAgentUnderOwedLimit(agentId: string, currency: string): Promise<void> {
    const balance = await this.getAgentBalance(agentId, currency);
    if (balance.blocked) {
      throw new HttpException(
        {
          error: AGENT_CASH_OWED_LIMIT_EXCEEDED,
          message: `Cash at Delivery orders are paused until you remit your outstanding cash balance (${balance.owed_balance} ${balance.currency}, limit ${balance.owed_limit} ${balance.currency}).`,
          owed_balance: balance.owed_balance,
          owed_limit: balance.owed_limit,
          currency: balance.currency,
        },
        HttpStatus.FORBIDDEN
      );
    }
  }

  async recordDeliveryOwed(params: {
    agentId: string;
    orderId: string;
    breakdown: CashAtDeliveryBreakdown;
    recordedByUserId: string;
    notes?: string;
  }): Promise<{ inserted: boolean; entryId: string | null }> {
    const idempotencyKey = `cash_delivery_owed:${params.orderId}`;
    return this.insertLedgerEntry({
      agent_id: params.agentId,
      order_id: params.orderId,
      currency: params.breakdown.currency,
      entry_type: 'delivery_owed',
      amount: params.breakdown.rendasuaOwed,
      client_cash_collected: params.breakdown.clientCashCollected,
      merchant_cash_paid: params.breakdown.merchantCashPaid,
      agent_delivery_pay: params.breakdown.agentDeliveryPay,
      rendasua_commission: params.breakdown.rendasuaCommission,
      rendasua_service_fee: params.breakdown.rendasuaServiceFee,
      rendasua_delivery_share: params.breakdown.rendasuaDeliveryShare,
      platform_tax_amount: params.breakdown.platformTaxAmount,
      idempotency_key: idempotencyKey,
      notes: params.notes ?? 'Cash at Delivery completed — Rendasua share owed by agent',
      recorded_by_user_id: params.recordedByUserId,
    });
  }

  async recordRefusalReimbursement(params: {
    agentId: string;
    orderId: string;
    currency: string;
    merchantCashPaid: number;
    recordedByUserId: string;
    notes?: string;
  }): Promise<{ inserted: boolean; entryId: string | null }> {
    const amount = -Math.abs(Number(params.merchantCashPaid) || 0);
    if (amount === 0) {
      return { inserted: false, entryId: null };
    }
    const res = await this.hasuraSystemService.executeMutation<{
      reimburse_failed_cash_delivery: Array<{
        id: string;
        amount: number | string;
        reference_id: string | null;
      }> | null;
    }>(
      `mutation ReimburseFailedCashDelivery($args: jsonb!) {
        reimburse_failed_cash_delivery(args: { p_args: $args }) {
          id
          amount
          reference_id
        }
      }`,
      {
        args: {
          order_id: params.orderId,
          agent_id: params.agentId,
          merchant_cash_paid: Math.abs(amount),
          recorded_by_user_id: params.recordedByUserId,
          notes:
            params.notes ??
            'Client refusal / no-show on Cash at Delivery — Rendasua covers merchant cash paid by agent',
        },
      }
    );
    const credit = res?.reimburse_failed_cash_delivery?.[0];
    if (
      !credit?.id ||
      credit.reference_id !== params.orderId ||
      Number(credit.amount) !== Math.abs(amount)
    ) {
      throw new Error('Cash at Delivery wallet reimbursement returned no valid credit');
    }
    return { inserted: true, entryId: credit.id };
  }

  async recordRemittanceReceived(params: {
    agentId: string;
    currency: string;
    amount: number;
    reference?: string;
    notes?: string;
    recordedByUserId: string;
    idempotencyKey?: string;
  }): Promise<{ inserted: boolean; entryId: string | null; balance: AgentCashBalanceView }> {
    const amt = Number(params.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      throw new HttpException(
        'Remittance amount must be greater than zero',
        HttpStatus.BAD_REQUEST
      );
    }
    const code = String(params.currency || 'XAF').trim().toUpperCase();
    const idempotencyKey =
      params.idempotencyKey?.trim() || `cash_remittance:${randomUUID()}`;
    const res = await this.insertLedgerEntry({
      agent_id: params.agentId,
      order_id: null,
      currency: code,
      entry_type: 'remittance_received',
      amount: -amt,
      idempotency_key: idempotencyKey,
      reference: params.reference?.trim() || null,
      notes: params.notes?.trim() || 'Off-platform cash remittance received by ops',
      recorded_by_user_id: params.recordedByUserId,
    });
    const balance = await this.getAgentBalance(params.agentId, code);
    return { ...res, balance };
  }

  async recordReimbursementPaid(params: {
    agentId: string;
    currency: string;
    amount: number;
    reference?: string;
    notes?: string;
    recordedByUserId: string;
    idempotencyKey?: string;
  }): Promise<{ inserted: boolean; entryId: string | null; balance: AgentCashBalanceView }> {
    const amt = Number(params.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      throw new HttpException(
        'Reimbursement amount must be greater than zero',
        HttpStatus.BAD_REQUEST
      );
    }
    const code = String(params.currency || 'XAF').trim().toUpperCase();
    const current = await this.getAgentBalance(params.agentId, code);
    if (current.reimbursement_due <= 0) {
      throw new HttpException(
        'Agent does not have a reimbursement due balance',
        HttpStatus.BAD_REQUEST
      );
    }
    if (amt > current.reimbursement_due + 0.001) {
      throw new HttpException(
        `Reimbursement amount (${amt}) exceeds reimbursement due (${current.reimbursement_due} ${code})`,
        HttpStatus.BAD_REQUEST
      );
    }
    const idempotencyKey =
      params.idempotencyKey?.trim() || `cash_reimbursement:${randomUUID()}`;
    const res = await this.insertLedgerEntry({
      agent_id: params.agentId,
      order_id: null,
      currency: code,
      entry_type: 'reimbursement_paid',
      amount: amt,
      idempotency_key: idempotencyKey,
      reference: params.reference?.trim() || null,
      notes: params.notes?.trim() || 'Off-platform refusal reimbursement paid to agent by ops',
      recorded_by_user_id: params.recordedByUserId,
    });
    const balance = await this.getAgentBalance(params.agentId, code);
    return { ...res, balance };
  }

  async getAgentLedger(params: {
    agentId: string;
    currency?: string;
    limit?: number;
  }): Promise<AgentCashLedgerRow[]> {
    const limit = Math.min(Math.max(Number(params.limit) || 50, 1), 200);
    const where: Record<string, unknown> = { agent_id: { _eq: params.agentId } };
    if (params.currency) {
      where.currency = { _eq: params.currency.trim().toUpperCase() };
    }
    const res = await this.hasuraSystemService.executeQuery<{
      agent_cash_ledger: AgentCashLedgerRow[];
    }>(
      `query GetAgentCashLedger($where: agent_cash_ledger_bool_exp!, $limit: Int!) {
        agent_cash_ledger(
          where: $where
          order_by: { created_at: desc }
          limit: $limit
        ) {
          id
          agent_id
          order_id
          currency
          entry_type
          amount
          client_cash_collected
          merchant_cash_paid
          agent_delivery_pay
          rendasua_commission
          rendasua_service_fee
          rendasua_delivery_share
          platform_tax_amount
          idempotency_key
          reference
          notes
          recorded_by_user_id
          created_at
          order {
            id
            order_number
          }
        }
      }`,
      { where, limit }
    );
    return (res?.agent_cash_ledger ?? []).map((row) => ({
      ...row,
      amount: Number(row.amount),
      client_cash_collected:
        row.client_cash_collected != null ? Number(row.client_cash_collected) : null,
      merchant_cash_paid:
        row.merchant_cash_paid != null ? Number(row.merchant_cash_paid) : null,
      agent_delivery_pay:
        row.agent_delivery_pay != null ? Number(row.agent_delivery_pay) : null,
      rendasua_commission:
        row.rendasua_commission != null ? Number(row.rendasua_commission) : null,
      rendasua_service_fee:
        row.rendasua_service_fee != null ? Number(row.rendasua_service_fee) : null,
      rendasua_delivery_share:
        row.rendasua_delivery_share != null ? Number(row.rendasua_delivery_share) : null,
      platform_tax_amount:
        row.platform_tax_amount != null ? Number(row.platform_tax_amount) : null,
    }));
  }

  async listAllAgentBalances(params?: {
    currency?: string;
    onlyNonZero?: boolean;
  }): Promise<
    Array<
      AgentCashBalanceView & {
        agent_name: string;
        agent_email: string | null;
        agent_phone: string | null;
        is_internal: boolean;
      }
    >
  > {
    const where: Record<string, unknown> = {};
    if (params?.currency) {
      where.currency = { _eq: params.currency.trim().toUpperCase() };
    }
    if (params?.onlyNonZero) {
      where.owed_balance = { _neq: 0 };
    }
    const res = await this.hasuraSystemService.executeQuery<{
      agent_cash_balances: Array<{
        agent_id: string;
        currency: string;
        owed_balance: number | string;
        updated_at: string;
        agent: {
          id: string;
          is_internal: boolean;
          user: {
            first_name: string | null;
            last_name: string | null;
            email: string | null;
            phone_number: string | null;
          } | null;
        } | null;
      }>;
    }>(
      `query ListAgentCashBalances($where: agent_cash_balances_bool_exp!) {
        agent_cash_balances(
          where: $where
          order_by: { owed_balance: desc }
          limit: 200
        ) {
          agent_id
          currency
          owed_balance
          updated_at
          agent {
            id
            is_internal
            user {
              first_name
              last_name
              email
              phone_number
            }
          }
        }
      }`,
      { where }
    );
    const rows = res?.agent_cash_balances ?? [];
    const limitCache = new Map<string, number>();
    const results = [];
    for (const row of rows) {
      let limit = limitCache.get(row.currency);
      if (limit == null) {
        limit = await this.getOwedLimit(row.currency);
        limitCache.set(row.currency, limit);
      }
      const owed = Number(row.owed_balance ?? 0);
      const user = row.agent?.user;
      results.push({
        agent_id: row.agent_id,
        currency: row.currency,
        owed_balance: owed,
        owed_limit: limit,
        blocked: owed >= limit,
        reimbursement_due: owed < 0 ? Math.abs(owed) : 0,
        updated_at: row.updated_at ?? null,
        agent_name: [user?.first_name, user?.last_name].filter(Boolean).join(' ').trim() || row.agent_id,
        agent_email: user?.email ?? null,
        agent_phone: user?.phone_number ?? null,
        is_internal: row.agent?.is_internal === true,
      });
    }
    return results;
  }

  private async insertLedgerEntry(
    object: Record<string, unknown>
  ): Promise<{ inserted: boolean; entryId: string | null }> {
    const res = await this.hasuraSystemService.executeMutation<{
      insert_agent_cash_ledger_one: { id: string } | null;
    }>(
      `mutation InsertAgentCashLedgerEntry($object: agent_cash_ledger_insert_input!) {
        insert_agent_cash_ledger_one(
          object: $object
          on_conflict: {
            constraint: agent_cash_ledger_idempotency_key_key
            update_columns: []
          }
        ) {
          id
        }
      }`,
      { object }
    );
    const entryId = res?.insert_agent_cash_ledger_one?.id ?? null;
    return { inserted: entryId != null, entryId };
  }
}
