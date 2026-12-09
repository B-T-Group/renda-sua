import {
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import { AccountsService } from '../accounts/accounts.service';
import { reportMoneyAnomaly } from '../common/utils/money-alert.util';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { NotificationsService } from '../notifications/notifications.service';
import type { FailedDeliveryFollowupReason } from '../notifications/failed-delivery-followup.messages';
import { OrderRiskContextService } from './order-risk-context.service';
import { OrdersService } from './orders.service';

export type ReturnFault = 'agent_fault' | 'client_fault' | 'item_fault';
export type HandoverDestination = 'store' | 'hub';
export type ReturnState =
  | 'pending'
  | 'at_hub'
  | 'handed_over'
  | 'accepted'
  | 'disputed'
  | 'closed';

export type ReturnActor =
  | { kind: 'agent'; userId: string }
  | { kind: 'business'; userId: string; businessId: string }
  | { kind: 'admin'; userId: string };

/**
 * Ops are alerted once when the agent has not handed the item over, the hub has not
 * got it to the seller, or the seller has not answered, for this long (Samuel 2026-12-06).
 */
export const RETURN_OPS_ALERT_AFTER_DAYS = 1;

const roundMoney = (value: number): number => Math.round(value * 100) / 100;
const faultKey = (fault: ReturnFault): string => fault.replace('_', '-');

interface ReturnRow {
  id: string;
  failed_delivery_id: string;
  order_id: string;
  business_id: string;
  agent_id: string | null;
  fault: ReturnFault;
  state: ReturnState;
  clawback_amount: number | string;
  clawback_taken: number | string | null;
  clawback_done_at: string | null;
  restore_inventory: boolean;
  restocked_at: string | null;
  handover_destination: HandoverDestination | null;
  handover_reference: string | null;
  at_hub_at: string | null;
  handed_over_at: string | null;
  handover_note: string | null;
  responded_at: string | null;
  response_note: string | null;
  order: {
    id: string;
    order_number: string;
    currency: string;
    business: {
      user_id: string;
      user?: { preferred_language?: string | null } | null;
    } | null;
    assigned_agent: { user_id: string } | null;
    order_items: any[];
  };
}

const RETURN_FIELDS = `
  id failed_delivery_id order_id business_id agent_id fault state
  clawback_amount clawback_taken clawback_done_at restore_inventory restocked_at
  handover_destination handover_reference at_hub_at
  handed_over_at handover_note responded_at response_note
  order {
    id order_number currency
    business { user_id user { preferred_language } }
    assigned_agent { user_id }
    order_items { id business_inventory_id item_variant_id quantity variant_snapshot }
  }
`;

@Injectable()
export class FailedDeliveryReturnsService {
  private readonly logger = new Logger(FailedDeliveryReturnsService.name);

  constructor(
    private readonly hasura: HasuraSystemService,
    private readonly accounts: AccountsService,
    private readonly orders: OrdersService,
    @Optional() private readonly notifications?: NotificationsService,
    @Optional() private readonly riskContext?: OrderRiskContextService
  ) {}

  /**
   * Opens the return for a resolved failed delivery (idempotent: one row per failed
   * delivery). Returns false when there is no agent to bring the item back, so the
   * caller keeps its old behaviour. The agent is pushed only on the first insert.
   */
  async openReturn(params: {
    failedDeliveryId: string;
    order: any;
    fault: ReturnFault;
    clawbackAmount: number;
    restoreInventory: boolean;
  }): Promise<boolean> {
    const { order } = params;
    const agentId: string | undefined = order.assigned_agent?.id;
    if (!agentId) return false;
    const res = await this.hasura.executeMutation<{
      insert_failed_delivery_returns_one: { id: string } | null;
    }>(
      `mutation OpenFailedDeliveryReturn($object: failed_delivery_returns_insert_input!) {
        insert_failed_delivery_returns_one(
          object: $object
          on_conflict: { constraint: failed_delivery_returns_failed_delivery_id_key, update_columns: [] }
        ) { id }
      }`,
      {
        object: {
          failed_delivery_id: params.failedDeliveryId,
          order_id: order.id,
          business_id: order.business_id,
          agent_id: agentId,
          fault: params.fault,
          clawback_amount:
            params.fault === 'item_fault'
              ? roundMoney(params.clawbackAmount)
              : 0,
          restore_inventory: params.restoreInventory,
        },
      }
    );
    if (res?.insert_failed_delivery_returns_one?.id) {
      await this.safely('agent return push', () =>
        this.notifications?.sendFailedDeliveryReturnPush({
          orderId: order.id,
          orderNumber: order.order_number,
          persona: 'agent',
          stage: 'requested',
          recipient: {
            userId: order.assigned_agent?.user?.id,
            preferredLanguage: order.assigned_agent?.user?.preferred_language,
          },
        })
      );
    }
    return true;
  }

  async getForOrder(orderId: string, actor: ReturnActor) {
    const row = await this.loadByOrder(orderId);
    if (!row) return { return: null };
    this.assertCanSee(row, actor);
    return {
      return: {
        id: row.id,
        order_id: row.order_id,
        order_number: row.order.order_number,
        fault: row.fault,
        state: row.state,
        clawback_amount: Number(row.clawback_amount || 0),
        currency: row.order.currency,
        handover_destination: row.handover_destination,
        handover_reference: row.handover_reference,
        at_hub_at: row.at_hub_at,
        handed_over_at: row.handed_over_at,
        responded_at: row.responded_at,
      },
    };
  }

  /**
   * The agent (or ops on the agent's behalf) records where the item went.
   *  - destination 'store' (default): the item is back at the seller's store, so the
   *    seller is asked to accept it (state handed_over).
   *  - destination 'hub': it was dropped at a Rendasua hub / drop point (state at_hub).
   *    A reference (which hub, free text) is required and ops are alerted to get it to
   *    the seller. Ops then record 'store' (the hub delivered it), which asks the seller.
   * There is no hub table: the reference is free text. Repeating a call is a no-op.
   */
  async handover(
    orderId: string,
    actor: ReturnActor,
    input: {
      destination?: HandoverDestination;
      reference?: string;
      note?: string;
    } = {}
  ) {
    if (actor.kind === 'business') {
      throw new HttpException(
        'Only the agent or ops can hand the item over',
        HttpStatus.FORBIDDEN
      );
    }
    const destination = input.destination ?? 'store';
    if (destination !== 'store' && destination !== 'hub') {
      throw new HttpException(
        'destination must be store or hub',
        HttpStatus.BAD_REQUEST
      );
    }
    const reference = input.reference?.trim().slice(0, 200) || null;
    if (destination === 'hub' && !reference) {
      throw new HttpException(
        'Say which hub the item was dropped at',
        HttpStatus.BAD_REQUEST
      );
    }
    const note = input.note?.trim().slice(0, 500) || null;
    const row = await this.requireByOrder(orderId);
    this.assertCanSee(row, actor);
    const to: ReturnState = destination === 'hub' ? 'at_hub' : 'handed_over';
    if (row.state === to) return { state: to };

    // Only ops can take an item from the hub to the seller; the agent hands over once.
    const from =
      actor.kind === 'admin' && destination === 'store'
        ? ['pending', 'at_hub']
        : ['pending'];
    const first = row.state === 'pending';
    const set = [
      `state: "${to}"`,
      'updated_at: $now',
      'ops_alerted_at: null',
      'handed_over_by: $by',
      to === 'at_hub' ? 'at_hub_at: $now' : 'handed_over_at: $now',
      ...(first
        ? [
            `handover_destination: "${destination}"`,
            'handover_reference: $reference',
            'handover_note: $note',
          ]
        : note
        ? ['handover_note: $note']
        : []),
    ].join(', ');
    // Declare only the variables the _set uses (GraphQL rejects unused ones).
    const usesNote = first || !!note;
    const declared = [
      '$id: uuid!',
      '$by: uuid!',
      '$now: timestamptz!',
      ...(usesNote ? ['$note: String'] : []),
      ...(first ? ['$reference: String'] : []),
    ].join(', ');
    const changed = await this.cas(
      `mutation HandOverFailedDeliveryReturn(${declared}) {
        update_failed_delivery_returns(
          where: { id: { _eq: $id }, state: { _in: [${from
            .map((f) => `"${f}"`)
            .join(', ')}] } }
          _set: { ${set} }
        ) { affected_rows }
      }`,
      {
        id: row.id,
        by: actor.userId,
        now: new Date().toISOString(),
        ...(usesNote ? { note } : {}),
        ...(first ? { reference } : {}),
      }
    );
    if (!changed) {
      if (row.state === to) return { state: to };
      throw new HttpException(
        `The return is ${row.state}`,
        HttpStatus.CONFLICT
      );
    }
    if (to === 'at_hub') {
      // The seller is asked only once the item reaches them; ops move it from the hub.
      if (actor.kind === 'agent') await this.alertOps(row, 'return_at_hub');
      return { state: to };
    }
    await this.safely('seller return push', () =>
      this.notifications?.sendFailedDeliveryReturnPush({
        orderId: row.order.id,
        orderNumber: row.order.order_number,
        persona: 'business',
        stage: 'handed_over',
        recipient: {
          userId: row.order.business?.user_id,
          preferredLanguage: row.order.business?.user?.preferred_language,
        },
        earningsAtStake: Number(row.clawback_amount) > 0,
      })
    );
    return { state: to };
  }

  /**
   * The seller (or ops on its behalf) accepts the item back. Each step is claimed or
   * keyed, so a retry after a crash finishes the rest without repeating anything:
   * accept CAS -> clawback (item fault, once) -> restock (once) -> close the follow-up.
   */
  async accept(orderId: string, actor: ReturnActor) {
    if (actor.kind === 'agent') {
      throw new HttpException(
        'Only the seller or ops can accept the return',
        HttpStatus.FORBIDDEN
      );
    }
    const row = await this.requireByOrder(orderId);
    this.assertCanSee(row, actor);
    const now = new Date().toISOString();
    const claimed = await this.cas(
      `mutation AcceptFailedDeliveryReturn($id: uuid!, $now: timestamptz!) {
        update_failed_delivery_returns(
          where: { id: { _eq: $id }, state: { _in: ["handed_over", "disputed"] } }
          _set: { state: "accepted", responded_at: $now, updated_at: $now }
        ) { affected_rows }
      }`,
      { id: row.id, now }
    );
    if (!claimed && row.state !== 'accepted') {
      throw new HttpException(
        row.state === 'pending'
          ? 'The agent has not handed the item over yet'
          : `The return is ${row.state}`,
        HttpStatus.CONFLICT
      );
    }

    const shortfall = await this.clawback(row);
    await this.restock(row);
    await this.closeFollowUp(row, shortfall);
    return { state: 'accepted' as ReturnState, clawback_shortfall: shortfall };
  }

  /** The seller disputes the item (missing, damaged, wrong). Ops decide by hand. */
  async dispute(orderId: string, actor: ReturnActor, note: string) {
    if (actor.kind !== 'business') {
      throw new HttpException(
        'Only the seller can dispute the return',
        HttpStatus.FORBIDDEN
      );
    }
    const trimmed = note?.trim();
    if (!trimmed) {
      throw new HttpException(
        'A note is required to dispute a return',
        HttpStatus.BAD_REQUEST
      );
    }
    const row = await this.requireByOrder(orderId);
    this.assertCanSee(row, actor);
    const now = new Date().toISOString();
    const changed = await this.cas(
      `mutation DisputeFailedDeliveryReturn($id: uuid!, $note: String!, $now: timestamptz!) {
        update_failed_delivery_returns(
          where: { id: { _eq: $id }, state: { _eq: "handed_over" } }
          _set: { state: "disputed", responded_at: $now, response_note: $note, updated_at: $now }
        ) { affected_rows }
      }`,
      { id: row.id, note: trimmed.slice(0, 500), now }
    );
    if (!changed) {
      if (row.state === 'disputed') return { state: 'disputed' as ReturnState };
      throw new HttpException(
        `The return is ${row.state}`,
        HttpStatus.CONFLICT
      );
    }
    await this.alertOps(row, 'return_disputed');
    return { state: 'disputed' as ReturnState };
  }

  /** Ops closes a return by hand (settled outside the app). No clawback, no restock. */
  async close(orderId: string, actor: ReturnActor, note: string) {
    if (actor.kind !== 'admin') {
      throw new HttpException(
        'Only ops can close a return',
        HttpStatus.FORBIDDEN
      );
    }
    const trimmed = note?.trim();
    if (!trimmed)
      throw new HttpException('note is required', HttpStatus.BAD_REQUEST);
    const row = await this.requireByOrder(orderId);
    const closed = await this.cas(
      `mutation CloseFailedDeliveryReturn($id: uuid!, $note: String!, $now: timestamptz!) {
        update_failed_delivery_returns(
          where: { id: { _eq: $id }, state: { _in: ["pending", "at_hub", "handed_over", "disputed"] } }
          _set: { state: "closed", response_note: $note, responded_at: $now, updated_at: $now }
        ) { affected_rows }
      }`,
      { id: row.id, note: trimmed.slice(0, 500), now: new Date().toISOString() }
    );
    if (!closed && row.state !== 'closed') {
      throw new HttpException(
        `The return is ${row.state}`,
        HttpStatus.CONFLICT
      );
    }
    await this.closeFollowUp(row, 0, trimmed);
    return { state: 'closed' as ReturnState };
  }

  /**
   * Cron sweep: ops are alerted once when the agent has not handed the item over, the
   * hub has not got it to the seller, or the seller has not answered, for
   * RETURN_OPS_ALERT_AFTER_DAYS day(s). The alert flag is reset on every transition, so
   * each stage can alert once. Served by the partial
   * sweep indexes; the alert is claimed first (ops_alerted_at IS NULL) so it goes once.
   */
  async sweepStale(
    now: Date = new Date()
  ): Promise<{ notHandedOver: number; atHub: number; noAnswer: number }> {
    const cutoff = new Date(
      now.getTime() - RETURN_OPS_ALERT_AFTER_DAYS * 86_400_000
    ).toISOString();
    const notHandedOver = await this.sweep(
      'pending',
      'created_at',
      cutoff,
      'return_not_handed_over'
    );
    const atHub = await this.sweep(
      'at_hub',
      'at_hub_at',
      cutoff,
      'return_stuck_at_hub'
    );
    const noAnswer = await this.sweep(
      'handed_over',
      'handed_over_at',
      cutoff,
      'return_no_answer'
    );
    return { notHandedOver, atHub, noAnswer };
  }

  private async sweep(
    state: 'pending' | 'at_hub' | 'handed_over',
    column: 'created_at' | 'at_hub_at' | 'handed_over_at',
    cutoff: string,
    reason: FailedDeliveryFollowupReason
  ): Promise<number> {
    const res = await this.hasura.executeQuery<{
      failed_delivery_returns: ReturnRow[];
    }>(
      `query StaleFailedDeliveryReturns($cutoff: timestamptz!) {
        failed_delivery_returns(
          where: { state: { _eq: "${state}" }, ops_alerted_at: { _is_null: true }, ${column}: { _lt: $cutoff } }
          order_by: { ${column}: asc }
          limit: 100
        ) { ${RETURN_FIELDS} }
      }`,
      { cutoff }
    );
    let alerted = 0;
    for (const row of res?.failed_delivery_returns ?? []) {
      const claimed = await this.cas(
        `mutation ClaimFailedDeliveryReturnAlert($id: uuid!, $state: String!, $now: timestamptz!) {
          update_failed_delivery_returns(
            where: { id: { _eq: $id }, state: { _eq: $state }, ops_alerted_at: { _is_null: true } }
            _set: { ops_alerted_at: $now }
          ) { affected_rows }
        }`,
        { id: row.id, state, now: new Date().toISOString() }
      );
      if (!claimed) continue;
      await this.alertOps(row, reason);
      alerted += 1;
    }
    return alerted;
  }

  /**
   * Takes the seller's net merchant earnings for this order back, once, after the return
   * is accepted (item fault). min(earnings, available) so a seller that already cashed
   * out is only partly recovered: the shortfall is returned, alerted and left on the
   * follow-up for ops (no automatic debt). The recovered amount is credited to the
   * Rendasua HQ account, which funded the client's refund.
   */
  private async clawback(row: ReturnRow): Promise<number> {
    if (Number(row.clawback_amount) <= 0 || row.clawback_done_at) {
      return Math.max(
        0,
        roundMoney(
          Number(row.clawback_amount) -
            Number(row.clawback_taken ?? row.clawback_amount)
        )
      );
    }
    const order = row.order;
    const recovered = await this.recoverEarnings(
      order,
      row.fault,
      Number(row.clawback_amount)
    );
    const { expected, taken } = recovered;
    const shortfall = roundMoney(Math.max(0, expected - taken));
    const done = await this.cas(
      `mutation FinishFailedDeliveryClawback($id: uuid!, $taken: numeric!, $now: timestamptz!) {
        update_failed_delivery_returns(
          where: { id: { _eq: $id }, clawback_done_at: { _is_null: true } }
          _set: { clawback_done_at: $now, clawback_taken: $taken, updated_at: $now }
        ) { affected_rows }
      }`,
      { id: row.id, taken, now: new Date().toISOString() }
    );
    if (shortfall > 0 && done) {
      reportMoneyAnomaly(
        this.logger,
        'failed_delivery_seller_clawback_short',
        `order=${order.order_number} orderId=${order.id} expected=${expected} taken=${taken} ${order.currency} (seller already withdrew)`,
        { orderId: order.id, expected, actual: taken }
      );
      await this.alertOps(
        row,
        'clawback_short',
        `${shortfall} ${order.currency} not recovered`
      );
    }
    return shortfall;
  }

  /**
   * Withdraws the seller's net merchant earnings for the order, once per earnings row
   * (keys failed-delivery:<fault>:seller-clawback[-i]:<order>), min(earnings, available),
   * and credits the same amount to Rendasua HQ. Safe to call again: every leg is keyed,
   * and a retry returns the same figures. Used on accept (item fault) and at resolution
   * (item fault on a perishable item, where nothing comes back).
   */
  async recoverEarnings(
    order: { id: string; order_number: string; currency: string },
    fault: ReturnFault,
    fallbackExpected = 0
  ): Promise<{ expected: number; taken: number; shortfall: number }> {
    const earnings = await this.hasura.executeQuery<{
      account_transactions: Array<{
        account_id: string;
        amount: number | string;
      }>;
    }>(
      `query FailedDeliveryMerchantEarnings($orderId: uuid!) {
        account_transactions(
          where: {
            reference_id: { _eq: $orderId }
            transaction_type: { _eq: deposit }
            memo: { _like: "Merchant earnings for order %" }
          }
        ) { account_id amount }
      }`,
      { orderId: order.id }
    );
    const hq = await this.hasura.getRendasuaHQUser();
    const hqAccount = hq?.id
      ? await this.hasura.getAccount(hq.id, order.currency)
      : null;
    if (!hqAccount?.id) {
      throw new HttpException(
        'Rendasua account not found; the return was accepted, retry to finish',
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
    let expected = 0;
    let taken = 0;
    for (const [index, earned] of (
      earnings?.account_transactions ?? []
    ).entries()) {
      const target = roundMoney(Number(earned.amount || 0));
      if (target <= 0) continue;
      expected += target;
      taken += await this.takeBack(
        order,
        fault,
        earned.account_id,
        target,
        hqAccount.id,
        index
      );
    }
    expected = roundMoney(expected || fallbackExpected);
    taken = roundMoney(taken);
    return {
      expected,
      taken,
      shortfall: roundMoney(Math.max(0, expected - taken)),
    };
  }

  private async takeBack(
    order: { id: string; order_number: string; currency: string },
    fault: ReturnFault,
    accountId: string,
    target: number,
    hqAccountId: string,
    index: number
  ): Promise<number> {
    const suffix = index === 0 ? '' : `-${index}`;
    const key = `failed-delivery:${faultKey(fault)}:seller-clawback${suffix}:${
      order.id
    }`;
    const hqKey = `failed-delivery:${faultKey(
      fault
    )}:seller-clawback-hq${suffix}:${order.id}`;
    let amount = await this.transactionAmount(key);
    if (amount === null) {
      const balance = await this.availableBalance(accountId);
      amount = roundMoney(Math.min(target, Math.max(0, balance)));
      if (amount > 0) {
        const result = await this.accounts.registerTransaction({
          accountId,
          amount,
          transactionType: 'withdrawal',
          memo: `Returned item clawback - order ${order.order_number}`,
          referenceId: order.id,
          idempotencyKey: key,
        });
        if (!result?.success) {
          throw new HttpException(
            `Seller clawback failed: ${
              result?.error ?? 'unknown'
            }; retry to finish`,
            HttpStatus.INTERNAL_SERVER_ERROR
          );
        }
        if (result.alreadyExists) {
          // A concurrent retry already took it: use what was actually withdrawn.
          amount = (await this.transactionAmount(key)) ?? amount;
        }
      }
    }
    if (amount > 0) {
      const credit = await this.accounts.registerTransaction({
        accountId: hqAccountId,
        amount,
        transactionType: 'deposit',
        memo: `Recovered from seller after returned item - order ${order.order_number}`,
        referenceId: order.id,
        skipCashAdvanceRepayment: true,
        idempotencyKey: hqKey,
      });
      if (!credit?.success) {
        throw new HttpException(
          `Recovered amount could not be credited to Rendasua: ${
            credit?.error ?? 'unknown'
          }; retry to finish`,
          HttpStatus.INTERNAL_SERVER_ERROR
        );
      }
    }
    return amount;
  }

  /** Returns the item to stock once, when the return says it should go back. */
  private async restock(row: ReturnRow): Promise<void> {
    if (
      !row.restore_inventory ||
      row.restocked_at ||
      !row.order.order_items?.length
    )
      return;
    const claimed = await this.cas(
      `mutation ClaimFailedDeliveryRestock($id: uuid!, $now: timestamptz!) {
        update_failed_delivery_returns(
          where: { id: { _eq: $id }, restocked_at: { _is_null: true } }
          _set: { restocked_at: $now }
        ) { affected_rows }
      }`,
      { id: row.id, now: new Date().toISOString() }
    );
    if (!claimed) return;
    try {
      await this.orders.updateReservedQuantities(
        row.order.order_items,
        'decrement'
      );
    } catch (error: unknown) {
      // Give the claim back so a retry restocks; never leave stock reserved forever.
      await this.cas(
        `mutation UnclaimFailedDeliveryRestock($id: uuid!) {
          update_failed_delivery_returns(where: { id: { _eq: $id } }, _set: { restocked_at: null }) { affected_rows }
        }`,
        { id: row.id }
      ).catch(() => undefined);
      throw error;
    }
  }

  /** Closes the ops follow-up, unless a clawback came up short (ops still has money to settle). */
  private async closeFollowUp(
    row: ReturnRow,
    shortfall: number,
    note?: string
  ): Promise<void> {
    if (shortfall > 0) {
      await this.hasura.executeMutation(
        `mutation NoteFailedDeliveryShortfall($id: uuid!, $note: String!) {
          update_failed_deliveries(
            where: { id: { _eq: $id }, seller_followup_state: { _eq: "open" } }
            _set: { seller_followup_note: $note }
          ) { affected_rows }
        }`,
        {
          id: row.failed_delivery_id,
          note: `Return accepted; clawback short by ${shortfall} ${row.order.currency}. Settle the rest with the seller.`,
        }
      );
      return;
    }
    await this.hasura.executeMutation(
      `mutation CloseFailedDeliveryFollowUpOnReturn($id: uuid!, $note: String!) {
        update_failed_deliveries(
          where: { id: { _eq: $id }, seller_followup_state: { _eq: "open" } }
          _set: { seller_followup_state: "closed", seller_followup_note: $note }
        ) { affected_rows }
      }`,
      {
        id: row.failed_delivery_id,
        note: note ?? 'Return accepted by the seller',
      }
    );
  }

  private async alertOps(
    row: ReturnRow,
    reason: FailedDeliveryFollowupReason,
    amountLabel?: string
  ): Promise<void> {
    await this.safely('ops alert', async () =>
      this.notifications?.notifyOpsFailedDeliveryFollowup({
        orderId: row.order.id,
        orderNumber: row.order.order_number,
        reason,
        fault: row.fault,
        amountLabel,
        action: await this.riskContext?.load(row.order.id),
      })
    );
  }

  private async loadByOrder(orderId: string): Promise<ReturnRow | null> {
    const res = await this.hasura.executeQuery<{
      failed_delivery_returns: ReturnRow[];
    }>(
      `query FailedDeliveryReturnByOrder($orderId: uuid!) {
        failed_delivery_returns(where: { order_id: { _eq: $orderId } }, limit: 1) { ${RETURN_FIELDS} }
      }`,
      { orderId }
    );
    return res?.failed_delivery_returns?.[0] ?? null;
  }

  private async requireByOrder(orderId: string): Promise<ReturnRow> {
    const row = await this.loadByOrder(orderId);
    if (!row) throw new HttpException('Return not found', HttpStatus.NOT_FOUND);
    return row;
  }

  private assertCanSee(row: ReturnRow, actor: ReturnActor): void {
    const allowed =
      actor.kind === 'admin' ||
      (actor.kind === 'agent' &&
        row.order.assigned_agent?.user_id === actor.userId) ||
      (actor.kind === 'business' && row.business_id === actor.businessId);
    if (!allowed)
      throw new HttpException('Return not found', HttpStatus.NOT_FOUND);
  }

  private async cas(
    mutation: string,
    variables: Record<string, unknown>
  ): Promise<boolean> {
    const res = await this.hasura.executeMutation<
      Record<string, { affected_rows: number } | null>
    >(mutation, variables);
    const first = Object.values(res ?? {})[0];
    return (first?.affected_rows ?? 0) === 1;
  }

  private async transactionAmount(key: string): Promise<number | null> {
    const res = await this.hasura.executeQuery<{
      account_transactions: Array<{ amount: number | string }>;
    }>(
      `query FindTransactionByIdempotencyKey($keys: [String!]!) {
        account_transactions(where: { idempotency_key: { _in: $keys } }, limit: 1) { id amount idempotency_key }
      }`,
      { keys: [key] }
    );
    const found = res?.account_transactions?.[0];
    return found ? roundMoney(Number(found.amount)) : null;
  }

  private async availableBalance(accountId: string): Promise<number> {
    const res = await this.hasura.executeQuery<{
      accounts_by_pk: { available_balance: number | string } | null;
    }>(
      `query FailedDeliveryAccountBalance($id: uuid!) { accounts_by_pk(id: $id) { available_balance } }`,
      { id: accountId }
    );
    return Number(res?.accounts_by_pk?.available_balance ?? 0);
  }

  private async safely(
    label: string,
    fn: () => Promise<unknown> | undefined
  ): Promise<void> {
    try {
      await fn();
    } catch (error: unknown) {
      this.logger.error(
        `failed-delivery return ${label} failed: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
  }
}
