import { BONUS_ROUTE, type BonusPersona } from './referralBonus';

/** Home of each shell that registers the referral bonus screen. */
export const BONUS_HOME: Record<BonusPersona, { root: string; tab: string }> = {
  agent: { root: 'MainTabs', tab: 'Dashboard' },
  business: { root: 'BusinessMainTabs', tab: 'BusinessDashboard' },
};

type StackLike = { routeNames?: readonly string[]; routes?: readonly { name: string }[] } | undefined;
type Route = { name: string; params?: object; state?: { index: number; routes: { name: string }[] } };
export type BonusNavAction =
  | { type: 'NAVIGATE'; payload: { name: string; params: { campaignId: string } } }
  | { type: 'RESET'; payload: { index: number; routes: Route[] } };

const homeRoute = (shell: BonusPersona): Route => ({
  name: BONUS_HOME[shell].root,
  state: { index: 0, routes: [{ name: BONUS_HOME[shell].tab }] },
});

/** The shell that owns this stack, read from its routes rather than the store. */
export function bonusShellOf(state: StackLike): BonusPersona | null {
  const names = state?.routeNames ?? [];
  if (names.includes(BONUS_HOME.business.root)) return 'business';
  if (names.includes(BONUS_HOME.agent.root)) return 'agent';
  return null;
}

/**
 * How a deep link opens the bonus screen, or null to retry later.
 * Both shells register the same route name. Right after a persona switch the
 * previous shell can still be mounted; opening the screen there left it as the
 * only route of the new shell, with no way back.
 */
export function openBonusAction(state: StackLike, persona: string, campaignId: string): BonusNavAction | null {
  const shell = bonusShellOf(state);
  if (!shell || shell !== persona || !state?.routeNames?.includes(BONUS_ROUTE)) return null;
  const params = { campaignId };
  if (state.routes?.[0]?.name === BONUS_HOME[shell].root) {
    return { type: 'NAVIGATE', payload: { name: BONUS_ROUTE, params } };
  }
  return { type: 'RESET', payload: { index: 1, routes: [homeRoute(shell), { name: BONUS_ROUTE, params }] } };
}

export type LeaveBonusNavigation = {
  canGoBack: () => boolean;
  goBack: () => void;
  getState: () => StackLike;
  dispatch: (action: BonusNavAction) => void;
};

/** Back to the previous screen, or to the shell's home when there is none. */
export function leaveBonus(navigation: LeaveBonusNavigation, fallback: BonusPersona): void {
  if (navigation.canGoBack()) {
    navigation.goBack();
    return;
  }
  const shell = bonusShellOf(navigation.getState()) ?? fallback;
  navigation.dispatch({ type: 'RESET', payload: { index: 0, routes: [homeRoute(shell)] } });
}
