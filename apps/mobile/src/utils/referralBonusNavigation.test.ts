import { describe, expect, it, vi } from 'vitest';
import { BONUS_HOME, bonusShellOf, leaveBonus, openBonusAction } from './referralBonusNavigation';

const ID = '11111111-2222-4333-8444-555555555555';
const stack = (home: string, routes: string[] = [home]) => ({
  routeNames: [home, 'Other', 'ReferralBonus'],
  routes: routes.map((name) => ({ name })),
});
const home = (root: string, tab: string) => ({ name: root, state: { index: 0, routes: [{ name: tab }] } });

describe.each([
  ['agent', 'business'],
  ['business', 'agent'],
] as const)('referral bonus navigation in the %s shell', (shell, other) => {
  const { root, tab } = BONUS_HOME[shell];
  const nav = (canGoBack: boolean) => ({
    canGoBack: () => canGoBack,
    goBack: vi.fn(),
    getState: () => stack(root, ['ReferralBonus']),
    dispatch: vi.fn(),
  });

  it('waits while the previous shell is still mounted', () => {
    expect(openBonusAction(stack(BONUS_HOME[other].root), shell, ID)).toBeNull();
    expect(openBonusAction({ routeNames: ['ClientMainTabs'], routes: [] }, shell, ID)).toBeNull();
    expect(openBonusAction(undefined, shell, ID)).toBeNull();
  });

  it('pushes on top of the current stack', () => {
    expect(openBonusAction(stack(root, [root, 'Other']), shell, ID)).toEqual({
      type: 'NAVIGATE',
      payload: { name: 'ReferralBonus', params: { campaignId: ID } },
    });
  });

  it('puts home underneath when the stack has none', () => {
    expect(openBonusAction(stack(root, ['Other']), shell, ID)).toEqual({
      type: 'RESET',
      payload: { index: 1, routes: [home(root, tab), { name: 'ReferralBonus', params: { campaignId: ID } }] },
    });
  });

  it('goes back when there is history', () => {
    const n = nav(true);
    leaveBonus(n, shell);
    expect(n.goBack).toHaveBeenCalledTimes(1);
    expect(n.dispatch).not.toHaveBeenCalled();
  });

  it('goes to the mounted shell home when there is no history', () => {
    const n = nav(false);
    leaveBonus(n, other);
    expect(bonusShellOf(n.getState())).toBe(shell);
    expect(n.goBack).not.toHaveBeenCalled();
    expect(n.dispatch).toHaveBeenCalledWith({ type: 'RESET', payload: { index: 0, routes: [home(root, tab)] } });
  });
});
