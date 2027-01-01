import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { NotificationsService } from '../notifications/notifications.service';
import type { GeoScope } from '../rbac/platform-permissions';

export type AgentCashReimbursementStatus = 'pending' | 'approved' | 'rejected';

export interface AgentCashReimbursementRow {
  id: string;
  order_id: string;
  agent_id: string;
  agent_user_id: string;
  amount: number | string;
  currency: string;
  country_code: string | null;
  status: AgentCashReimbursementStatus;
  notes: string | null;
  reviewed_at: string | null;
  rejection_reason: string | null;
  created_at: string;
  updated_at: string;
}

const ROW_FIELDS = `
  id
  order_id
  agent_id
  agent_user_id
  amount
  currency
  country_code
  status
  notes
  reviewed_at
  rejection_reason
  created_at
  updated_at
`;

/** Agent-facing view: no internal ids beyond the order. */
export function toAgentReimbursementView(row: AgentCashReimbursementRow) {
  return {
    id: row.id,
    order_id: row.order_id,
    amount: Number(row.amount),
    currency: row.currency,
    status: row.status,
    rejection_reason: row.status === 'rejected' ? row.rejection_reason : null,
    reviewed_at: row.reviewed_at,
    created_at: row.created_at,
  };
}

/**
 * Agent merchant-cash reimbursements for failed Pay on Delivery orders.
 * Marking the delivery failed opens one pending reimbursement per order; the
 * wallet is credited only when a finance admin approves it.
 */
@Injectable()
export class AgentCashReimbursementsService {
  private readonly logger = new Logger(AgentCashReimbursementsService.name);

  constructor(
    private readonly hasura: HasuraSystemService,
    private readonly notifications: NotificationsService
  ) {}

  async findByOrderId(orderId: string): Promise<AgentCashReimbursementRow | null> {
    const res = await this.hasura.executeQuery<{
      agent_cash_reimbursements: AgentCashReimbursementRow[];
    }>(
      `query AgentCashReimbursementByOrder($orderId: uuid!) {
        agent_cash_reimbursements(where: { order_id: { _eq: $orderId } }, limit: 1) {
          ${ROW_FIELDS}
        }
      }`,
      { orderId }
    );
    return res.agent_cash_reimbursements?.[0] ?? null;
  }

  /**
   * Opens the pending reimbursement (idempotent, one per order, never reopens a
   * rejected one) and alerts admins once when it is newly created.
   */
  async requestForFailedOrder(params: {
    orderId: string;
    agentId: string;
    merchantCashPaid: number;
    recordedByUserId: string;
    notes?: string;
  }): Promise<AgentCashReimbursementRow> {
    const before = await this.findByOrderId(params.orderId).catch(() => undefined);
    const res = await this.hasura.executeMutation<{
      request_failed_cash_delivery_reimbursement: AgentCashReimbursementRow[] | null;
    }>(
      `mutation RequestFailedCashDeliveryReimbursement($args: jsonb!) {
        request_failed_cash_delivery_reimbursement(args: { p_args: $args }) {
          ${ROW_FIELDS}
        }
      }`,
      {
        args: {
          order_id: params.orderId,
          agent_id: params.agentId,
          merchant_cash_paid: params.merchantCashPaid,
          recorded_by_user_id: params.recordedByUserId,
          notes: params.notes ?? null,
        },
      }
    );
    const row = res?.request_failed_cash_delivery_reimbursement?.[0];
    if (!row?.id || row.order_id !== params.orderId) {
      throw new Error('Cash at Delivery reimbursement request returned no row');
    }
    if (before === null && row.status === 'pending') {
      void this.notifications
        .notifyAdminsAgentCashReimbursementPending({
          reimbursementId: row.id,
          orderId: row.order_id,
          amount: Number(row.amount),
          currency: row.currency,
          countryCode: row.country_code,
        })
        .catch(() => undefined);
    }
    return row;
  }

  // ---------------------------------------------------------------- agent views

  private async agentIdForUser(userId: string): Promise<string> {
    const res = await this.hasura.executeQuery<{ agents: Array<{ id: string }> }>(
      `query AgentIdForUser($userId: uuid!) {
        agents(where: { user_id: { _eq: $userId } }, limit: 1) { id }
      }`,
      { userId }
    );
    const id = res.agents?.[0]?.id;
    if (!id) {
      throw new ForbiddenException({ success: false, error: 'AGENT_ONLY' });
    }
    return id;
  }

  async listForAgentUser(userId: string, limit?: number) {
    const agentId = await this.agentIdForUser(userId);
    const res = await this.hasura.executeQuery<{
      agent_cash_reimbursements: AgentCashReimbursementRow[];
    }>(
      `query AgentCashReimbursementsForAgent($agentId: uuid!, $limit: Int!) {
        agent_cash_reimbursements(
          where: { agent_id: { _eq: $agentId } }
          order_by: { created_at: desc }
          limit: $limit
        ) {
          ${ROW_FIELDS}
          order { order_number }
        }
      }`,
      { agentId, limit: Math.min(Math.max(limit ?? 50, 1), 100) }
    );
    return (res.agent_cash_reimbursements ?? []).map((row) => ({
      ...toAgentReimbursementView(row),
      order_number: (row as any).order?.order_number ?? null,
    }));
  }

  /** The reimbursement for one order, only for the agent it belongs to. */
  async getForAgentUserOrder(userId: string, orderId: string) {
    const agentId = await this.agentIdForUser(userId);
    const row = await this.findByOrderId(orderId);
    if (!row || row.agent_id !== agentId) return null;
    return toAgentReimbursementView(row);
  }

  // ---------------------------------------------------------------- admin

  async listForAdmin(opts: {
    status?: string;
    currency?: string;
    countryCode?: string;
    scope?: GeoScope;
    limit?: number;
    offset?: number;
  }) {
    const where: Record<string, unknown> = {};
    if (opts.status && opts.status !== 'all') {
      const statuses = opts.status
        .split(',')
        .map((s) => s.trim())
        .filter((s) => ['pending', 'approved', 'rejected'].includes(s));
      if (statuses.length) where.status = { _in: statuses };
    }
    if (opts.currency) where.currency = { _eq: opts.currency.toUpperCase() };
    const scoped = scopeCountries(opts.scope);
    const country = opts.countryCode?.toUpperCase();
    if (scoped) {
      where._and = [
        ...(country ? [{ country_code: { _eq: country } }] : []),
        { country_code: { _in: scoped } },
      ];
    } else if (country) {
      where.country_code = { _eq: country };
    }
    const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
    const res = await this.hasura.executeQuery<{
      agent_cash_reimbursements: Array<AgentCashReimbursementRow & Record<string, unknown>>;
      agent_cash_reimbursements_aggregate: { aggregate: { count: number } };
    }>(
      `query AdminAgentCashReimbursements($where: agent_cash_reimbursements_bool_exp!, $limit: Int!, $offset: Int!) {
        agent_cash_reimbursements(where: $where, order_by: { created_at: desc }, limit: $limit, offset: $offset) {
          ${ROW_FIELDS}
          order { id order_number current_status }
          agent { id user { id first_name last_name email phone_number } }
        }
        agent_cash_reimbursements_aggregate(where: $where) { aggregate { count } }
      }`,
      { where, limit, offset: Math.max(opts.offset ?? 0, 0) }
    );
    return {
      reimbursements: res.agent_cash_reimbursements ?? [],
      total: res.agent_cash_reimbursements_aggregate?.aggregate?.count ?? 0,
    };
  }

  private async getById(id: string) {
    const res = await this.hasura.executeQuery<{
      agent_cash_reimbursements_by_pk:
        | (AgentCashReimbursementRow & Record<string, unknown>)
        | null;
    }>(
      `query AdminAgentCashReimbursement($id: uuid!) {
        agent_cash_reimbursements_by_pk(id: $id) {
          ${ROW_FIELDS}
          order {
            id
            order_number
            current_status
            merchant_cash_amount
            merchant_cash_paid_at
            failed_delivery { status resolution_type failure_reason { reason_en reason_fr } notes }
          }
          agent { id user { id first_name last_name email phone_number } }
          reviewed_by_user { id first_name last_name }
        }
      }`,
      { id }
    );
    return res.agent_cash_reimbursements_by_pk;
  }

  private async requireRow(id: string, scope?: GeoScope) {
    const row = await this.getById(id);
    if (!row || !scopeAllows(scope, row.country_code)) {
      throw new NotFoundException({ success: false, error: 'REIMBURSEMENT_NOT_FOUND' });
    }
    return row;
  }

  async getForAdmin(id: string, scope?: GeoScope) {
    return this.requireRow(id, scope);
  }

  async approve(adminUserId: string, id: string, scope?: GeoScope) {
    const row = await this.requireRow(id, scope);
    if (row.status === 'approved') return row;
    if (row.status !== 'pending') {
      throw new ConflictException({
        success: false,
        error: 'INVALID_STATUS',
        data: { status: row.status },
      });
    }
    let updated: AgentCashReimbursementRow | undefined;
    try {
      const res = await this.hasura.executeMutation<{
        approve_agent_cash_reimbursement: AgentCashReimbursementRow[] | null;
      }>(
        `mutation ApproveAgentCashReimbursement($args: jsonb!) {
          approve_agent_cash_reimbursement(args: { p_args: $args }) {
            ${ROW_FIELDS}
          }
        }`,
        { args: { id, admin_user_id: adminUserId } }
      );
      updated = res?.approve_agent_cash_reimbursement?.[0];
    } catch (error: any) {
      throw this.mapDbError(error);
    }
    if (!updated?.id || updated.status !== 'approved') {
      throw new ConflictException({ success: false, error: 'APPROVAL_FAILED' });
    }
    // Only the call that moved pending -> approved notifies (retries see approved above,
    // and a concurrent loser returns the approved row without a second credit).
    void this.notifyAgent(updated, 'approved');
    return (await this.getById(id)) ?? updated;
  }

  async reject(adminUserId: string, id: string, reason: string, scope?: GeoScope) {
    const cleanReason = String(reason ?? '').trim();
    if (cleanReason.length < 3 || cleanReason.length > 1000) {
      throw new BadRequestException({
        success: false,
        error: 'REJECTION_REASON_REQUIRED',
        message: 'Enter a reason (3 to 1000 characters)',
      });
    }
    const row = await this.requireRow(id, scope);
    if (row.status === 'rejected') return row;
    if (row.status !== 'pending') {
      throw new ConflictException({
        success: false,
        error: 'INVALID_STATUS',
        data: { status: row.status },
      });
    }
    let updated: AgentCashReimbursementRow | undefined;
    try {
      const res = await this.hasura.executeMutation<{
        reject_agent_cash_reimbursement: AgentCashReimbursementRow[] | null;
      }>(
        `mutation RejectAgentCashReimbursement($args: jsonb!) {
          reject_agent_cash_reimbursement(args: { p_args: $args }) {
            ${ROW_FIELDS}
          }
        }`,
        { args: { id, admin_user_id: adminUserId, reason: cleanReason } }
      );
      updated = res?.reject_agent_cash_reimbursement?.[0];
    } catch (error: any) {
      throw this.mapDbError(error);
    }
    if (!updated?.id || updated.status !== 'rejected') {
      throw new ConflictException({ success: false, error: 'REJECTION_FAILED' });
    }
    void this.notifyAgent(updated, 'rejected');
    return (await this.getById(id)) ?? updated;
  }

  private mapDbError(error: any) {
    const message = String(error?.message ?? error);
    if (message.includes('agent_cash_reimbursement_not_pending')) {
      return new ConflictException({ success: false, error: 'INVALID_STATUS' });
    }
    if (message.includes('agent_cash_reimbursement_already_credited')) {
      return new ConflictException({ success: false, error: 'ALREADY_CREDITED' });
    }
    if (message.includes('agent_cash_reimbursement_not_found')) {
      return new NotFoundException({ success: false, error: 'REIMBURSEMENT_NOT_FOUND' });
    }
    if (message.includes('cash_delivery_refusal_legacy_ledger_requires_review')) {
      return new ConflictException({ success: false, error: 'LEGACY_LEDGER_REQUIRES_REVIEW' });
    }
    if (message.includes('cash_delivery_refusal_already_settled')) {
      return new ConflictException({ success: false, error: 'ORDER_ALREADY_SETTLED' });
    }
    if (message.includes('cash_delivery_refusal_')) {
      return new ConflictException({
        success: false,
        error: 'REIMBURSEMENT_NOT_ELIGIBLE',
        message: message.match(/cash_delivery_refusal_[a-z_]+/)?.[0],
      });
    }
    return error;
  }

  private async notifyAgent(
    row: AgentCashReimbursementRow,
    status: 'approved' | 'rejected'
  ) {
    try {
      await this.notifications.notifyAgentCashReimbursementStatus({
        userId: row.agent_user_id,
        orderId: row.order_id,
        status,
        amount: Number(row.amount),
        currency: row.currency,
        reason: status === 'rejected' ? row.rejection_reason : null,
      });
    } catch (error: any) {
      this.logger.warn(
        `agent_cash_reimbursement_notify_failed id=${row.id}: ${error?.message ?? error}`
      );
    }
  }
}

/** Countries a scoped admin may act on (whole-country grants and state grants). */
export function scopeCountries(scope?: GeoScope): string[] | null {
  if (!scope || scope.all) return null;
  const set = new Set<string>([
    ...scope.countries.map((c) => c.toUpperCase()),
    ...scope.states.map((s) => s.countryCode.toUpperCase()),
  ]);
  return [...set];
}

export function scopeAllows(scope: GeoScope | undefined, countryCode: string | null): boolean {
  const scoped = scopeCountries(scope);
  if (!scoped) return true;
  return !!countryCode && scoped.includes(countryCode.toUpperCase());
}
