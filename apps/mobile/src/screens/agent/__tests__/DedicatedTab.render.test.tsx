/**
 * Dedicated tab (My Businesses): slot times live on the tab, the openings card
 * shows only for openings that fit the agent's times, auto-assign needs a store.
 */
import React from 'react';
import { screen } from '@testing-library/react-native';
import { renderWithProviders } from '../../../__tests__/test-utils';
import { ThemeProvider } from '../../../contexts/ThemeContext';
import AgentBusinessesHubScreen from '../AgentBusinessesHubScreen';
import dedicatedAgentsService from '../../../services/dedicatedAgentsService';
import { __resetSlotPrefsCache } from '../../../hooks/useSlotPreferences';

jest.mock('../../../services/dedicatedAgentsService', () => ({
  __esModule: true,
  default: {
    getSlotPreferences: jest.fn(),
    getDesignatedMine: jest.fn(() => Promise.resolve({ success: true, offers: [], upcoming: [] })),
    updateSlotPreferences: jest.fn(),
    getOpportunities: jest.fn(),
    getMyAssignments: jest.fn(),
  },
}));
jest.mock('../../../hooks/useAgentFocus', () => ({
  useAgentFocus: () => ({ showDelivery: true, showCommercial: false }),
}));
jest.mock('../../../hooks/useLeaveDedicatedStore', () => ({
  useLeaveDedicatedStore: () => ({
    sheet: null,
    submitting: false,
    snack: null,
    setSnack: jest.fn(),
    openConfirm: jest.fn(),
    close: jest.fn(),
    confirm: jest.fn(),
  }),
}));
jest.mock('../../../components/referrals/AgentBusinessReferralContent', () => ({
  AgentBusinessReferralContent: () => null,
}));
jest.mock('../../../components/dedicated/DesignatedListSection', () => ({
  DesignatedListSection: () => null,
}));
jest.mock('../../../components/dedicated/LeaveStoreSheet', () => ({ __esModule: true, default: () => null }));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useFocusEffect: (cb: () => any) => jest.requireActual('react').useEffect(cb, [cb]),
}));

const service = jest.mocked(dedicatedAgentsService);
const navigation = { navigate: jest.fn() } as any;
const prefs = (m: boolean, a: boolean, e: boolean) => ({
  preferences: { morning: m, afternoon: a, evening: e },
  allOff: !m && !a && !e,
  autoAssign: false,
});
const opening = (slotKey: string, over: Record<string, unknown> = {}) => ({
  id: `p-${slotKey}`,
  slots: [{ slotKey }],
  application: null,
  disabledReason: null,
  ...over,
});
const assignment = {
  assignmentId: 'a1',
  locationId: 'l1',
  storeName: 'Bio Market',
  slotKey: 'morning',
  status: 'active',
};
const renderTab = () =>
  renderWithProviders(
    <ThemeProvider>
      <AgentBusinessesHubScreen navigation={navigation} route={{ params: { tab: 'dedicated' } } as any} />
    </ThemeProvider>
  );

beforeEach(() => {
  jest.clearAllMocks();
  __resetSlotPrefsCache();
  service.getSlotPreferences.mockResolvedValue(prefs(true, false, false) as any);
  service.getMyAssignments.mockResolvedValue({ success: true, assignments: [] } as any);
  service.getOpportunities.mockResolvedValue({ success: true, opportunities: [] } as any);
});

describe('Dedicated tab', () => {
  it('shows the time toggles on the tab and hides the openings card without openings', async () => {
    await renderTab();
    expect(await screen.findByTestId('slot-toggle-morning')).toBeTruthy();
    expect(screen.queryByTestId('businesses-hub-openings')).toBeNull();
    expect(screen.queryByTestId('businesses-hub-manage')).toBeNull();
    expect(screen.queryByTestId('dedicated-explainer')).toBeNull();
    expect(screen.queryByTestId('auto-assign-toggle')).toBeNull();
    expect(await screen.findByTestId('dedicated-empty')).toBeTruthy();
  });

  it('shows the openings card only for openings that fit the turned-on times', async () => {
    service.getOpportunities.mockResolvedValue({
      success: true,
      opportunities: [opening('morning'), opening('evening')],
    } as any);
    await renderTab();
    expect(await screen.findByTestId('businesses-hub-openings')).toBeTruthy();
    expect(screen.getByText('1')).toBeTruthy();
  });

  it('hides the openings card when every opening is outside the turned-on times', async () => {
    service.getOpportunities.mockResolvedValue({ success: true, opportunities: [opening('evening')] } as any);
    await renderTab();
    await screen.findByTestId('slot-toggle-morning');
    expect(screen.queryByTestId('businesses-hub-openings')).toBeNull();
  });

  it('shows auto-assign and Manage once the agent has a dedicated store', async () => {
    service.getMyAssignments.mockResolvedValue({ success: true, assignments: [assignment] } as any);
    await renderTab();
    expect(await screen.findByTestId('auto-assign-toggle')).toBeTruthy();
    expect(await screen.findByTestId('businesses-hub-manage')).toBeTruthy();
  });
});
