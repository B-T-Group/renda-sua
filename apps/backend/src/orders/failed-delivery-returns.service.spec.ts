jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class NotificationsService {},
}));
import { HttpException } from '@nestjs/common';
import type { ReturnActor } from './failed-delivery-returns.service';
import { FailedDeliveryReturnsService } from './failed-delivery-returns.service';

type Row = Record<string, any>;

/** In-memory Hasura + ledger: just enough for the return state machine and clawback. */
function harness(
  over: Partial<Row> = {},
  opts: { balance?: number; earnings?: number[]; staleReads?: number } = {}
) {
  let staleReads = opts.staleReads ?? 0;
  const ret: Row = {
    id: 'r1',
    failed_delivery_id: 'fd1',
    order_id: 'o1',
    business_id: 'b1',
    agent_id: 'a1',
    fault: 'item_fault',
    state: 'pending',
    clawback_amount: 44,
    clawback_taken: null,
    clawback_done_at: null,
    restore_inventory: true,
    restocked_at: null,
    handed_over_at: null,
    ops_alerted_at: null,
    order: {
      id: 'o1',
      order_number: 'ORD-1',
      currency: 'CAD',
      business: { user_id: 'bu1', user: { preferred_language: 'fr' } },
      assigned_agent: { user_id: 'au1' },
      order_items: [{ id: 'i1', business_inventory_id: 'inv1', quantity: 1 }],
    },
    ...over,
  };
  const followup = { state: 'open', note: null as string | null };
  const ledger = new Map<string, number>();
  let balance = opts.balance ?? 100;
  const earnings = opts.earnings ?? [44];
  const affected = (n: number) => ({ affected_rows: n });

  const executeQuery = jest.fn(async (q: string, v: Row) => {
    if (q.includes('FailedDeliveryReturnByOrder'))
      return { failed_delivery_returns: [ret] };
    if (q.includes('StaleFailedDeliveryReturns')) {
      const stateMatch = /state: \{ _eq: "(\w+)" \}/.exec(q)?.[1];
      return {
        failed_delivery_returns:
          ret.state === stateMatch && !ret.ops_alerted_at ? [ret] : [],
      };
    }
    if (q.includes('FailedDeliveryMerchantEarnings')) {
      return {
        account_transactions: earnings.map((amount, i) => ({
          account_id: `s${i}`,
          amount,
        })),
      };
    }
    if (q.includes('FindTransactionByIdempotencyKey')) {
      const k = v.keys[0];
      if (staleReads > 0) {
        // Simulates the other request registering between our read and our write.
        staleReads -= 1;
        return { account_transactions: [] };
      }
      return {
        account_transactions: ledger.has(k) ? [{ amount: ledger.get(k) }] : [],
      };
    }
    if (q.includes('FailedDeliveryAccountBalance'))
      return { accounts_by_pk: { available_balance: balance } };
    throw new Error(`unexpected query ${q.slice(0, 60)}`);
  });
  const executeMutation = jest.fn(async (q: string, v: Row) => {
    if (q.includes('OpenFailedDeliveryReturn'))
      return { insert_failed_delivery_returns_one: { id: 'r1' } };
    if (q.includes('HandOverFailedDeliveryReturn')) {
      if (ret.state !== 'pending')
        return { update_failed_delivery_returns: affected(0) };
      Object.assign(ret, { state: 'handed_over', handed_over_at: v.now });
      return { update_failed_delivery_returns: affected(1) };
    }
    if (q.includes('AcceptFailedDeliveryReturn')) {
      if (!['handed_over', 'disputed'].includes(ret.state))
        return { update_failed_delivery_returns: affected(0) };
      ret.state = 'accepted';
      return { update_failed_delivery_returns: affected(1) };
    }
    if (q.includes('DisputeFailedDeliveryReturn')) {
      if (ret.state !== 'handed_over')
        return { update_failed_delivery_returns: affected(0) };
      ret.state = 'disputed';
      return { update_failed_delivery_returns: affected(1) };
    }
    if (q.includes('CloseFailedDeliveryReturn')) {
      if (!['pending', 'handed_over', 'disputed'].includes(ret.state))
        return { update_failed_delivery_returns: affected(0) };
      ret.state = 'closed';
      return { update_failed_delivery_returns: affected(1) };
    }
    if (q.includes('FinishFailedDeliveryClawback')) {
      if (ret.clawback_done_at)
        return { update_failed_delivery_returns: affected(0) };
      Object.assign(ret, { clawback_done_at: v.now, clawback_taken: v.taken });
      return { update_failed_delivery_returns: affected(1) };
    }
    if (q.includes('UnclaimFailedDeliveryRestock')) {
      ret.restocked_at = null;
      return { update_failed_delivery_returns: affected(1) };
    }
    if (q.includes('ClaimFailedDeliveryRestock')) {
      if (ret.restocked_at)
        return { update_failed_delivery_returns: affected(0) };
      ret.restocked_at = v.now;
      return { update_failed_delivery_returns: affected(1) };
    }
    if (q.includes('ClaimFailedDeliveryReturnAlert')) {
      if (ret.ops_alerted_at)
        return { update_failed_delivery_returns: affected(0) };
      ret.ops_alerted_at = v.now;
      return { update_failed_delivery_returns: affected(1) };
    }
    if (q.includes('CloseFailedDeliveryFollowUpOnReturn')) {
      followup.state = 'closed';
      followup.note = v.note;
      return { update_failed_deliveries: affected(1) };
    }
    if (q.includes('NoteFailedDeliveryShortfall')) {
      followup.note = v.note;
      return { update_failed_deliveries: affected(1) };
    }
    throw new Error(`unexpected mutation ${q.slice(0, 60)}`);
  });
  const registerTransaction = jest.fn(async (p: Row) => {
    if (ledger.has(p.idempotencyKey))
      return { success: true, alreadyExists: true };
    ledger.set(p.idempotencyKey, p.amount);
    if (p.transactionType === 'withdrawal') balance -= p.amount;
    return { success: true };
  });
  const updateReservedQuantities = jest.fn().mockResolvedValue(undefined);
  const sendFailedDeliveryReturnPush = jest.fn().mockResolvedValue(true);
  const notifyOpsFailedDeliveryFollowup = jest
    .fn()
    .mockResolvedValue(undefined);
  const service = new FailedDeliveryReturnsService(
    {
      executeQuery,
      executeMutation,
      getRendasuaHQUser: jest.fn().mockResolvedValue({ id: 'hq' }),
      getAccount: jest.fn().mockResolvedValue({ id: 'hq-acct' }),
    } as never,
    { registerTransaction } as never,
    { updateReservedQuantities } as never,
    { sendFailedDeliveryReturnPush, notifyOpsFailedDeliveryFollowup } as never,
    { load: jest.fn().mockResolvedValue(undefined) } as never
  );
  return {
    service,
    ret,
    followup,
    ledger,
    registerTransaction,
    updateReservedQuantities,
    sendFailedDeliveryReturnPush,
    notifyOpsFailedDeliveryFollowup,
    executeMutation,
  };
}

const agent: ReturnActor = { kind: 'agent', userId: 'au1' };
const seller: ReturnActor = {
  kind: 'business',
  userId: 'bu1',
  businessId: 'b1',
};
const admin: ReturnActor = { kind: 'admin', userId: 'ops1' };
const status = async (p: Promise<unknown>) =>
  p.then(
    () => 200,
    (e) => (e instanceof HttpException ? e.getStatus() : 500)
  );

describe('FailedDeliveryReturnsService', () => {
  it('opens a return and asks the agent to bring the item back; no agent means no return', async () => {
    const h = harness();
    const order = {
      id: 'o1',
      business_id: 'b1',
      order_number: 'ORD-1',
      assigned_agent: {
        id: 'a1',
        user: { id: 'au1', preferred_language: 'en' },
      },
    };
    await expect(
      h.service.openReturn({
        failedDeliveryId: 'fd1',
        order,
        fault: 'item_fault',
        clawbackAmount: 44,
        restoreInventory: true,
      })
    ).resolves.toBe(true);
    expect(h.sendFailedDeliveryReturnPush).toHaveBeenCalledWith(
      expect.objectContaining({ persona: 'agent', stage: 'requested' })
    );
    await expect(
      h.service.openReturn({
        failedDeliveryId: 'fd1',
        order: { ...order, assigned_agent: null },
        fault: 'item_fault',
        clawbackAmount: 44,
        restoreInventory: true,
      })
    ).resolves.toBe(false);
  });

  it('only the assigned agent or ops hands over; the seller is then pushed with the earnings at stake', async () => {
    const h = harness();
    expect(await status(h.service.handover('o1', seller))).toBe(403);
    expect(
      await status(
        h.service.handover('o1', { kind: 'agent', userId: 'someone-else' })
      )
    ).toBe(404);
    await h.service.handover('o1', agent, 'at the counter');
    expect(h.ret.state).toBe('handed_over');
    expect(h.sendFailedDeliveryReturnPush).toHaveBeenCalledWith(
      expect.objectContaining({
        persona: 'business',
        stage: 'handed_over',
        earningsAtStake: true,
      })
    );
    // a second tap is a no-op, no second push
    await h.service.handover('o1', agent);
    expect(h.sendFailedDeliveryReturnPush).toHaveBeenCalledTimes(1);
  });

  it('cannot accept before the item is handed over', async () => {
    const h = harness();
    expect(await status(h.service.accept('o1', seller))).toBe(409);
    expect(h.registerTransaction).not.toHaveBeenCalled();
  });

  it('a different seller cannot see or accept the return', async () => {
    const h = harness({ state: 'handed_over' });
    expect(
      await status(
        h.service.accept('o1', {
          kind: 'business',
          userId: 'x',
          businessId: 'b2',
        })
      )
    ).toBe(404);
    expect(h.registerTransaction).not.toHaveBeenCalled();
  });

  it('item fault: accepting takes the earnings back once, credits HQ, restocks and closes the follow-up', async () => {
    const h = harness({ state: 'handed_over' });
    await expect(h.service.accept('o1', seller)).resolves.toMatchObject({
      state: 'accepted',
      clawback_shortfall: 0,
    });
    expect(h.registerTransaction).toHaveBeenCalledTimes(2);
    expect(h.registerTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId: 's0',
        amount: 44,
        transactionType: 'withdrawal',
        idempotencyKey: 'failed-delivery:item-fault:seller-clawback:o1',
      })
    );
    expect(h.registerTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId: 'hq-acct',
        amount: 44,
        transactionType: 'deposit',
        idempotencyKey: 'failed-delivery:item-fault:seller-clawback-hq:o1',
      })
    );
    expect(h.updateReservedQuantities).toHaveBeenCalledTimes(1);
    expect(h.followup.state).toBe('closed');
    expect(h.ret.clawback_taken).toBe(44);
  });

  it('accepting twice (double tap, retry) moves money and stock once', async () => {
    const h = harness({ state: 'handed_over' });
    await h.service.accept('o1', seller);
    await h.service.accept('o1', seller);
    expect(h.ledger.size).toBe(2);
    expect(h.updateReservedQuantities).toHaveBeenCalledTimes(1);
  });

  it('a crash after the withdrawal is finished by a retry without a second withdrawal', async () => {
    const h = harness({ state: 'handed_over' });
    h.registerTransaction
      .mockImplementationOnce(async (p: Row) => {
        h.ledger.set(p.idempotencyKey, p.amount);
        return { success: true };
      })
      .mockRejectedValueOnce(new Error('boom'));
    await expect(h.service.accept('o1', seller)).rejects.toThrow('boom');
    expect(h.ret.state).toBe('accepted');
    await expect(h.service.accept('o1', seller)).resolves.toMatchObject({
      clawback_shortfall: 0,
    });
    const withdrawals = h.registerTransaction.mock.calls.filter(
      ([p]) => p.transactionType === 'withdrawal'
    );
    expect(withdrawals).toHaveLength(1);
    expect(h.ledger.get('failed-delivery:item-fault:seller-clawback:o1')).toBe(
      44
    );
    expect(
      h.ledger.get('failed-delivery:item-fault:seller-clawback-hq:o1')
    ).toBe(44);
  });

  it('a concurrent request that registered the withdrawal first: the amount actually taken is used', async () => {
    // Our first read misses (stale); the other request has already withdrawn 44 and the
    // balance is now low, so recomputing from the balance would wrongly give 14.
    const h = harness({ state: 'handed_over' }, { balance: 14, staleReads: 1 });
    h.ledger.set('failed-delivery:item-fault:seller-clawback:o1', 44);
    await expect(h.service.accept('o1', seller)).resolves.toMatchObject({
      clawback_shortfall: 0,
    });
    expect(
      h.ledger.get('failed-delivery:item-fault:seller-clawback-hq:o1')
    ).toBe(44);
    expect(h.ret.clawback_taken).toBe(44);
  });

  it('a seller that already cashed out is only partly recovered: shortfall alerted, follow-up stays open', async () => {
    const h = harness({ state: 'handed_over' }, { balance: 14 });
    await expect(h.service.accept('o1', seller)).resolves.toMatchObject({
      clawback_shortfall: 30,
    });
    expect(h.ledger.get('failed-delivery:item-fault:seller-clawback:o1')).toBe(
      14
    );
    expect(
      h.ledger.get('failed-delivery:item-fault:seller-clawback-hq:o1')
    ).toBe(14);
    expect(h.notifyOpsFailedDeliveryFollowup).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'clawback_short' })
    );
    expect(h.followup.state).toBe('open');
    expect(h.followup.note).toMatch(/short by 30/);
    // retry: no new alert, no more money
    await h.service.accept('o1', seller);
    expect(h.notifyOpsFailedDeliveryFollowup).toHaveBeenCalledTimes(1);
    expect(h.ledger.size).toBe(2);
  });

  it('agent or client fault: accepting moves no seller money, restocks and closes', async () => {
    const h = harness({
      state: 'handed_over',
      fault: 'agent_fault',
      clawback_amount: 0,
    });
    await h.service.accept('o1', seller);
    expect(h.registerTransaction).not.toHaveBeenCalled();
    expect(h.updateReservedQuantities).toHaveBeenCalledTimes(1);
    expect(h.followup.state).toBe('closed');
  });

  it('no restock when the business chose not to restore the item', async () => {
    const h = harness({ state: 'handed_over', restore_inventory: false });
    await h.service.accept('o1', seller);
    expect(h.updateReservedQuantities).not.toHaveBeenCalled();
  });

  it('a failed restock gives the claim back so a retry restocks', async () => {
    const h = harness({
      state: 'handed_over',
      fault: 'agent_fault',
      clawback_amount: 0,
    });
    h.updateReservedQuantities.mockRejectedValueOnce(new Error('db'));
    await expect(h.service.accept('o1', seller)).rejects.toThrow('db');
    expect(h.ret.restocked_at).toBeNull();
    await h.service.accept('o1', seller);
    expect(h.updateReservedQuantities).toHaveBeenCalledTimes(2);
    expect(h.ret.restocked_at).not.toBeNull();
  });

  it('dispute needs a note, alerts ops, takes no money; ops can still accept afterwards', async () => {
    const h = harness({ state: 'handed_over' });
    expect(await status(h.service.dispute('o1', seller, '  '))).toBe(400);
    expect(await status(h.service.dispute('o1', agent, 'x'))).toBe(403);
    await h.service.dispute('o1', seller, 'box is empty');
    expect(h.ret.state).toBe('disputed');
    expect(h.notifyOpsFailedDeliveryFollowup).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'return_disputed' })
    );
    expect(h.registerTransaction).not.toHaveBeenCalled();
    await h.service.accept('o1', admin);
    expect(h.ledger.size).toBe(2);
  });

  it('ops close needs a note and does no clawback or restock', async () => {
    const h = harness({ state: 'disputed' });
    expect(await status(h.service.close('o1', seller, 'x'))).toBe(403);
    expect(await status(h.service.close('o1', admin, ''))).toBe(400);
    await h.service.close('o1', admin, 'settled by phone');
    expect(h.ret.state).toBe('closed');
    expect(h.registerTransaction).not.toHaveBeenCalled();
    expect(h.updateReservedQuantities).not.toHaveBeenCalled();
    expect(h.followup.state).toBe('closed');
  });

  it('sweep alerts ops once for an item not handed over and once for an unanswered return', async () => {
    const h = harness();
    await expect(h.service.sweepStale()).resolves.toEqual({
      notHandedOver: 1,
      noAnswer: 0,
    });
    await expect(h.service.sweepStale()).resolves.toEqual({
      notHandedOver: 0,
      noAnswer: 0,
    });
    expect(h.notifyOpsFailedDeliveryFollowup).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'return_not_handed_over' })
    );

    const h2 = harness({ state: 'handed_over' });
    await expect(h2.service.sweepStale()).resolves.toEqual({
      notHandedOver: 0,
      noAnswer: 1,
    });
    expect(h2.notifyOpsFailedDeliveryFollowup).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'return_no_answer' })
    );
  });

  it('getForOrder returns null without a return and hides it from strangers', async () => {
    const h = harness();
    await expect(h.service.getForOrder('o1', seller)).resolves.toMatchObject({
      return: { state: 'pending', clawback_amount: 44 },
    });
    expect(
      await status(
        h.service.getForOrder('o1', {
          kind: 'business',
          userId: 'x',
          businessId: 'b2',
        })
      )
    ).toBe(404);
  });
});
