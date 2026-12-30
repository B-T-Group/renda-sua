/* eslint-disable @typescript-eslint/no-explicit-any */
const mockPersona = { activePersona: 'agent' };
jest.mock('../../stores/RootStore', () => ({ useStore: () => ({ persona: mockPersona, auth: { isAuthenticated: false, user: null } }) }));
jest.mock('../../services/referralBonusApi', () => ({ loadActiveBonus: jest.fn(), loadBonusDetail: jest.fn() }));
jest.mock('../../utils/referralAnalytics', () => ({ trackReferralShared: jest.fn() }));
jest.mock('../../config/auth0', () => ({ getEnv: () => ({ apiUrl: 'https://prod.api.rendasua.com/api' }) }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

import React from 'react';
import { BackHandler, Text, View } from 'react-native';
import {
  CommonActions,
  NavigationContainer,
  StackActions,
  StackRouter,
  createNavigationContainerRef,
  createNavigatorFactory,
  useNavigationBuilder,
} from '@react-navigation/native';
import { act, cleanup, fireEvent, waitFor } from '@testing-library/react-native';
import { renderWithProviders } from '@/__tests__/test-utils';
import { ThemeProvider } from '@/contexts/ThemeContext';
import i18n from '@/i18n';
import { loadBonusDetail } from '@/services/referralBonusApi';
import { BONUS_HOME, openBonusAction } from '@/utils/referralBonusNavigation';
import ReferralBonusScreen from './ReferralBonusScreen';

const ID = '11111111-2222-4333-8444-555555555555';
const detail = {"campaign":{"id":ID,"countryCode":"CM","timezone":"Africa/Douala","currency":"XAF","amount":5000,"minItems":5,"maxPerReferrer":5,"startsAt":"2026-12-01T08:00:00Z","endsAt":"2099-01-31T22:59:00Z","state":"live","endReason":null,"persona":"agent"},"referralCode":"K7M4QX","earnedCount":0,"earnedAmount":0,"payoutPhone":null,"referrals":[]};

/** Real stack router with a plain header, so headerLeft can be pressed. */
function TestStack(props: any) {
  const { state, descriptors, NavigationContent } = useNavigationBuilder(StackRouter, props);
  const d: any = descriptors[state.routes[state.index].key];
  return (
    <NavigationContent>
      <View key={state.routes[state.index].key}>
        {d.options.headerLeft?.({})}
        {d.render()}
      </View>
    </NavigationContent>
  );
}
const Stack: any = createNavigatorFactory(TestStack as any)();
const Home = () => <Text>home</Text>;
const Other = () => <Text>other</Text>;

function Shell({ home, only }: { home: string; only?: boolean }) {
  return (
    <Stack.Navigator initialRouteName={only ? 'ReferralBonus' : home}>
      <Stack.Screen name={home} component={Home} />
      <Stack.Screen name="Other" component={Other} />
      <Stack.Screen name="ReferralBonus" component={ReferralBonusScreen} initialParams={{ campaignId: ID }} />
    </Stack.Navigator>
  );
}

const tree = (ref: any, home: string, only?: boolean) => (
  <ThemeProvider>
    <NavigationContainer ref={ref}>
      <Shell key={home} home={home} only={only} />
    </NavigationContainer>
  </ThemeProvider>
);

async function mount(home: string, only?: boolean) {
  const ref: any = createNavigationContainerRef();
  const view: any = await renderWithProviders(tree(ref, home, only));
  const names = () => ref.getRootState().routes.map((r: any) => r.name);
  return { ref, view, names };
}

const load = loadBonusDetail as jest.Mock;
let handlers: (() => boolean)[] = [];
// Like React Native: newest listener first.
const hardwareBack = () => [...handlers].reverse().some((h) => h());

beforeEach(async () => {
  await i18n.changeLanguage('en');
  mockPersona.activePersona = 'agent';
  load.mockReset();
  load.mockRejectedValue({ status: 404 });
  handlers = [];
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation(((_: string, cb: () => boolean) => {
    handlers.push(cb);
    return { remove: () => { handlers = handlers.filter((h) => h !== cb); } };
  }) as never);
});
afterEach(() => cleanup());

describe('ReferralBonusScreen back', () => {
  it.each(['agent', 'business'] as const)('in-app entry in the %s shell returns to the previous screen', async (shell) => {
    mockPersona.activePersona = shell;
    load.mockResolvedValue(detail);
    const { root } = BONUS_HOME[shell];
    const { ref, view, names } = await mount(root);
    await act(async () => { ref.dispatch(StackActions.push('Other')); });
    await act(async () => { ref.navigate('ReferralBonus', { campaignId: ID }); });
    await view.findByText('K7M4QX');
    expect(!!view.queryByTestId('bonus-agent-extra')).toBe(shell === 'agent');
    await fireEvent.press(view.getByTestId('bonus-back'));
    expect(names()).toEqual([root, 'Other']);
    await act(async () => { ref.navigate('ReferralBonus', { campaignId: ID }); });
    await view.findByText('K7M4QX');
    await act(async () => { hardwareBack(); });
    expect(names()).toEqual([root, 'Other']);
  });

  it.each(['agent', 'business'] as const)('with no history, the %s shell goes home', async (shell) => {
    mockPersona.activePersona = shell;
    const { root } = BONUS_HOME[shell];
    const { view, names } = await mount(root, true);
    await view.findByText('This offer isn’t available for your account.');
    await fireEvent.press(view.getByTestId('bonus-back'));
    expect(names()).toEqual([root]);
  });

  it('the unavailable state has its own Back button', async () => {
    const { view, names } = await mount('MainTabs', true);
    await fireEvent.press(await view.findByTestId('bonus-unavailable-back'));
    expect(names()).toEqual(['MainTabs']);
  });

  it('Android back with no history goes home', async () => {
    const { view, names } = await mount('MainTabs', true);
    await view.findByTestId('bonus-back');
    let handled: boolean | undefined;
    await act(async () => { handled = hardwareBack(); });
    expect(handled).toBe(true);
    expect(names()).toEqual(['MainTabs']);
  });

  it.each([
    ['loading', () => new Promise(() => undefined)],
    ['failed', () => Promise.reject({ status: 500 })],
  ])('keeps the header back while %s', async (_, impl) => {
    load.mockImplementation(impl);
    const { view, names } = await mount('MainTabs', true);
    await fireEvent.press(await view.findByTestId('bonus-back'));
    await waitFor(() => expect(names()).toEqual(['MainTabs']));
  });

  it('a link opened into the previous shell used to strand the screen', async () => {
    const { ref, view, names } = await mount('BusinessMainTabs');
    await act(async () => { ref.dispatch(CommonActions.navigate('ReferralBonus', { campaignId: ID })); });
    await view.rerender(tree(ref, 'MainTabs'));
    expect(names()).toEqual(['ReferralBonus']);
  });

  it('a link now waits for the target shell and keeps home underneath', async () => {
    const { ref, view, names } = await mount('BusinessMainTabs');
    expect(openBonusAction(ref.getRootState(), 'agent', ID)).toBeNull();
    await view.rerender(tree(ref, 'MainTabs'));
    await act(async () => { ref.dispatch(openBonusAction(ref.getRootState(), 'agent', ID)); });
    expect(names()).toEqual(['MainTabs', 'ReferralBonus']);
  });

  it('rebuilds the stack with home underneath', async () => {
    const { ref, names } = await mount('MainTabs', true);
    await act(async () => { ref.dispatch(openBonusAction(ref.getRootState(), 'agent', ID)); });
    expect(names()).toEqual(['MainTabs', 'ReferralBonus']);
  });
});
