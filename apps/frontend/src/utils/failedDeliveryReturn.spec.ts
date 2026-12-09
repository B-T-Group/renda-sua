import {
  type FailedDeliveryReturn,
  afterHandover,
  agentReturnKind,
  amountTakenBack,
  buildDisputeNote,
  canSendDispute,
  canSendHandover,
  earningsAtStake,
  isDeliveryOverdue,
  orderMayHaveReturn,
  returnAgentFirstName,
  returnItemLines,
  returnStoreAddress,
  returnStoreName,
  sellerReturnKind,
} from './failedDeliveryReturn';

const ret = (over: Partial<FailedDeliveryReturn> = {}): FailedDeliveryReturn => ({
  id: 'r1',
  order_id: 'o1',
  order_number: 'ORD-1',
  fault: 'item_fault',
  state: 'pending',
  clawback_amount: 465,
  currency: 'XAF',
  handover_destination: null,
  handover_reference: null,
  ...over,
});

describe('failed delivery return view state', () => {
  it('only asks about failed orders', () => {
    expect(orderMayHaveReturn('failed')).toBe(true);
    expect(orderMayHaveReturn('complete')).toBe(false);
    expect(orderMayHaveReturn(undefined)).toBe(false);
  });

  it('maps every state for the agent', () => {
    expect(agentReturnKind(ret({ state: 'pending' }))).toBe('bring_back');
    expect(agentReturnKind(ret({ state: 'at_hub' }))).toBe('at_hub');
    expect(agentReturnKind(ret({ state: 'handed_over' }))).toBe('waiting_store');
    expect(agentReturnKind(ret({ state: 'disputed' }))).toBe('checking');
    expect(agentReturnKind(ret({ state: 'accepted' }))).toBe('none');
    expect(agentReturnKind(ret({ state: 'closed' }))).toBe('none');
    expect(agentReturnKind(null)).toBe('none');
  });

  it('maps every state for the seller', () => {
    expect(sellerReturnKind(ret({ state: 'pending' }))).toBe('awaiting_handover');
    expect(sellerReturnKind(ret({ state: 'at_hub' }))).toBe('at_hub');
    expect(sellerReturnKind(ret({ state: 'handed_over' }))).toBe('answer');
    expect(sellerReturnKind(ret({ state: 'disputed' }))).toBe('disputed');
    expect(sellerReturnKind(ret({ state: 'accepted' }))).toBe('accepted');
    expect(sellerReturnKind(ret({ state: 'closed' }))).toBe('closed');
    expect(sellerReturnKind(undefined)).toBe('none');
  });

  it('only mentions earnings for an item fault with money at stake', () => {
    expect(earningsAtStake(ret())).toBe(true);
    expect(earningsAtStake(ret({ clawback_amount: 0 }))).toBe(false);
    expect(earningsAtStake(ret({ fault: 'agent_fault' }))).toBe(false);
    expect(earningsAtStake(ret({ fault: 'client_fault', clawback_amount: 500 }))).toBe(false);
  });

  it('works out what was taken back after a shortfall', () => {
    expect(amountTakenBack(465, 0)).toBe(465);
    expect(amountTakenBack(465, 100)).toBe(365);
    expect(amountTakenBack(465, 465)).toBe(0);
    expect(amountTakenBack(465, 900)).toBe(0);
    expect(amountTakenBack(465, null)).toBe(465);
    expect(amountTakenBack(465, -50)).toBe(465);
    expect(amountTakenBack('465.5' as unknown as number, '100.25' as unknown as number)).toBe(
      365.25
    );
  });

  it('builds the dispute note and needs something to send', () => {
    expect(buildDisputeNote('damaged', '')).toBe('Item damaged');
    expect(buildDisputeNote('damaged', ' box crushed ')).toBe('Item damaged: box crushed');
    expect(buildDisputeNote(null, 'only a line')).toBe('only a line');
    expect(buildDisputeNote(null, '  ')).toBe('');
    expect(buildDisputeNote('missing', 'x'.repeat(600)).length).toBe(500);
    expect(canSendDispute(null, '')).toBe(false);
    expect(canSendDispute('wrong', '')).toBe(true);
    expect(canSendDispute(null, 'text')).toBe(true);
  });

  it('needs a hub name only for a hub drop', () => {
    expect(canSendHandover('store', '')).toBe(true);
    expect(canSendHandover('hub', '  ')).toBe(false);
    expect(canSendHandover('hub', 'Hub Akwa')).toBe(true);
  });

  it('updates the return after a handover', () => {
    const next = afterHandover(ret(), 'hub', ' Hub Akwa ', 'at_hub');
    expect(next.state).toBe('at_hub');
    expect(next.handover_destination).toBe('hub');
    expect(next.handover_reference).toBe('Hub Akwa');
    const store = afterHandover(ret(), 'store', 'ignored', 'handed_over');
    expect(store.handover_reference).toBeNull();
  });

  it('flags overdue only while the item is with the agent', () => {
    const at = '2026-12-06T10:00:00Z';
    expect(isDeliveryOverdue({ current_status: 'out_for_delivery', delivery_overdue_at: at })).toBe(true);
    expect(isDeliveryOverdue({ current_status: 'picked_up', delivery_overdue_at: at })).toBe(true);
    expect(isDeliveryOverdue({ current_status: 'in_transit', delivery_overdue_at: null })).toBe(false);
    expect(isDeliveryOverdue({ current_status: 'complete', delivery_overdue_at: at })).toBe(false);
    expect(isDeliveryOverdue({ current_status: 'out_for_delivery' })).toBe(false);
  });

  it('reads store, address, agent and items from the order', () => {
    const order = {
      business_location: { name: 'Marché Akwa', address: { address_line_1: 'Rue 12', city: 'Douala' } },
      business: { name: 'Boutique' },
      assigned_agent: { user: { first_name: 'Paul' } },
      order_items: [
        {
          id: 'a',
          quantity: 2,
          item_name: 'Sac',
          item: { name: 'Sac noir', item_images: [{ image_url: 'https://img/a.png' }] },
          variant_name: 'M',
        },
        { id: 'b', quantity: 1, item_name: 'Cap' },
      ],
    };
    expect(returnStoreName(order)).toBe('Marché Akwa');
    expect(returnStoreName({ business: { name: 'Boutique' } })).toBe('Boutique');
    expect(returnStoreAddress(order)).toBe('Rue 12, Douala');
    expect(returnStoreAddress({})).toBe('');
    expect(returnAgentFirstName(order)).toBe('Paul');
    expect(returnAgentFirstName({})).toBe('');
    expect(returnItemLines(order)).toEqual([
      { id: 'a', name: 'Sac noir · M', quantity: 2, imageUrl: 'https://img/a.png' },
      { id: 'b', name: 'Cap', quantity: 1, imageUrl: null },
    ]);
  });
});
