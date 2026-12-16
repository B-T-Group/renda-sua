import {
  filterAgentHomeActionsNeeded,
  shouldHideAgentNowHero,
} from './agentHomeActiveDelivery';

describe('filterAgentHomeActionsNeeded', () => {
  const items = [
    { kind: 'id_verification' },
    { kind: 'setup_payouts' },
    { kind: 'active_orders' },
    { kind: 'payment_plan_pending' },
  ];

  it('removes active_orders when the Home Active Orders section is shown', () => {
    expect(filterAgentHomeActionsNeeded(items, true).map((item) => item.kind)).toEqual([
      'id_verification',
      'setup_payouts',
      'payment_plan_pending',
    ]);
  });

  it('removes setup rows when the activation checklist is shown', () => {
    expect(
      filterAgentHomeActionsNeeded(items, false, true).map((item) => item.kind)
    ).toEqual(['active_orders', 'payment_plan_pending']);
  });

  it('keeps setup and active_orders when neither surface is shown', () => {
    expect(filterAgentHomeActionsNeeded(items, false, false)).toEqual(items);
  });
});

describe('shouldHideAgentNowHero', () => {
  it('hides the hero when Active Orders has at least one item', () => {
    expect(shouldHideAgentNowHero(1)).toBe(true);
    expect(shouldHideAgentNowHero(3)).toBe(true);
  });

  it('keeps the hero when Active Orders is empty', () => {
    expect(shouldHideAgentNowHero(0)).toBe(false);
  });
});
