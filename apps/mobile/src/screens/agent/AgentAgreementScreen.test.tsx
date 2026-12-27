import Module from 'node:module';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  getMe: vi.fn(),
  status: vi.fn(),
  ensure: vi.fn(),
  focusCallbacks: new Set<() => void>(),
  countries: [{ code: 'CA', name: 'Canada', signupEnabled: true }],
  language: 'en',
  platform: 'ios',
  changeLanguage: async () => undefined,
  t: (key: string, fallback?: unknown) => {
    const french: Record<string, string> = {
      'agentContract.idIssueDate': 'Date d’émission',
      'agentContract.previousMonth': 'Mois précédent',
    };
    if (state.language === 'fr' && french[key]) return french[key];
    return typeof fallback === 'string' ? fallback : key;
  },
}));

vi.mock('react-native', () => ({
  ScrollView: 'ScrollView',
  View: 'View',
  Pressable: 'Pressable',
  Platform: {
    get OS() {
      return state.platform;
    },
  },
  StyleSheet: { create: (s: unknown) => s, absoluteFill: {} },
  Keyboard: { dismiss: () => undefined },
}));
vi.mock('react-native-paper', () => ({
  Button: 'Button',
  Text: 'Text',
  TextInput: 'TextInput',
  SegmentedButtons: 'SegmentedButtons',
  RadioButton: { Group: 'RadioGroup', Item: 'RadioItem' },
}));
vi.mock('@react-navigation/native', async () => {
  const R = await import('react');
  return {
    useNavigation: () => ({ navigate: () => undefined }),
    useFocusEffect: (cb: () => void) => {
      R.useEffect(() => {
        cb();
        state.focusCallbacks.add(cb);
        return () => {
          state.focusCallbacks.delete(cb);
        };
      }, [cb]);
    },
  };
});
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: state.t, i18n: { language: state.language } }),
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ bottom: 0 }),
}));
vi.mock('../../components/illustrations/AgentAgreementIllustration', () => ({
  AgentAgreementIllustration: 'Illustration',
}));
vi.mock('../../components/forms/SearchablePickerModal', () => ({
  SearchablePickerModal: 'Picker',
}));
vi.mock('../../contexts/ThemeContext', () => ({
  useTheme: () => ({
    colors: {
      pageBackground: '#fff',
      surface: '#fff',
      border: '#ccc',
      error: { main: '#f00' },
      primary: { main: '#00f', contrast: '#fff' },
      text: { primary: '#000', secondary: '#555' },
    },
  }),
}));
vi.mock('../../hooks/useSupportedCountries', () => ({
  useSupportedCountries: () => ({ countries: state.countries, loading: false }),
  filterSignupEnabledCountries: (c: unknown[]) => c,
}));
vi.mock('../../hooks/useLanguage', () => ({
  useLanguage: () => ({ changeLanguage: state.changeLanguage }),
}));
vi.mock('../../services/apiClient', () => ({ api: {} }));
vi.mock('../../services/agentContractApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/agentContractApi')>()),
  agentContractApi: {
    status: state.status,
    ensure: state.ensure,
    resend: vi.fn(),
    refresh: vi.fn(),
  },
}));
vi.mock('../../services/agentApi', () => ({
  agentApi: { users: { getMe: state.getMe } },
}));
vi.mock('../../navigation/rootNavigationRef', () => ({
  openAgentDashboard: vi.fn(),
}));
vi.mock('../../components/agent/SignatureCheckPanel', () => ({
  SignatureCheckPanel: 'SignatureCheckPanel',
}));
vi.mock('../../components/common/AppModal', async () => {
  const R = await import('react');
  return {
    AppModal: (props: Record<string, unknown>) =>
      props.visible ? R.createElement('Modal', props) : null,
  };
});
vi.mock('@expo/vector-icons/MaterialCommunityIcons', () => ({
  default: 'Icon',
}));
vi.mock('../../theme', () => ({ spacing: { lg: 16, md: 12 } }));

import AgentAgreementScreen from './AgentAgreementScreen';
import {
  clearDashboardDataCache,
  setProfileMeCache,
} from '../../utils/dashboardDataCache';
import type { MeUser } from '../../types/me';

type Node = {
  type: unknown;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  props: Record<string, any>;
  children: unknown[];
  findAll: (fn: (n: Node) => boolean) => Node[];
};
type Renderer = { root: Node; unmount: () => void };
const tr = Module.createRequire(import.meta.url)('react-test-renderer') as {
  create: (el: React.ReactElement) => Renderer;
  act: (cb: () => void | Promise<void>) => Promise<void>;
};

let current: Renderer | null = null;

const unsigned = {
  required: true,
  signed: false,
  status: null,
  templateKey: 'representative_en',
  language: 'en',
  needsNationality: true,
  needsIdNumber: true,
  needsIdDetails: true,
  needsActivity: true,
  missingPhone: false,
  missingEmail: false,
  signerEmail: 'agent@example.com',
};

function user(agent: Record<string, unknown> | null): MeUser {
  return { id: 'user-1', country: 'CA', agent } as MeUser;
}
function profile(agent: Record<string, unknown> | null) {
  state.getMe.mockResolvedValue({ success: true, user: user(agent) });
}
async function mount() {
  await tr.act(async () => {
    current = tr.create(<AgentAgreementScreen />);
  });
}
function find(
  type: string,
  predicate: (n: Node) => boolean = () => true
): Node[] {
  return current?.root.findAll((n) => n.type === type && predicate(n)) ?? [];
}
function activityVisible() {
  return (
    find('View', (n) => n.props.testID === 'agent-agreement-activity').length >
    0
  );
}
function sendButton() {
  return find(
    'Button',
    (n) => n.props.children === 'Email me the agreement'
  )[0];
}
function byId(id: string): Node {
  const found = current?.root.findAll(
    (n) => typeof n.type === 'string' && n.props.testID === id
  )[0];
  if (!found) throw new Error('Element not found: ' + id);
  return found;
}
async function press(id: string) {
  await tr.act(async () => {
    const node = byId(id);
    if (!node.props.disabled) node.props.onPress();
  });
}
async function pickDate(field: string, date: string) {
  const [year, month] = date.split('-').map(Number);
  await press(field);
  await press('date-picker-header');
  for (let i = 0; i < 20; i++) {
    const years = find('Pressable', (n) =>
      String(n.props.testID ?? '').startsWith('date-picker-year-')
    ).map((n) =>
      Number(String(n.props.testID).slice('date-picker-year-'.length))
    );
    if (years.includes(year)) break;
    await press(year < years[0] ? 'date-picker-previous' : 'date-picker-next');
  }
  await press(`date-picker-year-${year}`);
  await press(`date-picker-month-${month}`);
  await press(`date-picker-day-${date}`);
}
async function fillDetails() {
  await tr.act(async () => {
    find('Picker', (n) => n.props.title === 'ID type')[0].props.onSelect({
      id: 'passport',
    });
  });
  await tr.act(async () => {
    find(
      'TextInput',
      (n) => n.props.label === 'ID number'
    )[0].props.onChangeText('AB123');
  });
  await pickDate('agent-agreement-id-issue-date', '2020-01-15');
  await pickDate('agent-agreement-id-expiry', '2030-01-15');
}
async function send() {
  await tr.act(async () => {
    sendButton().props.onPress();
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 27, 23, 30));
  state.language = 'en';
  state.platform = 'ios';
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  (globalThis as Record<string, unknown>).React = React;
  clearDashboardDataCache();
  state.getMe.mockReset();
  state.status.mockReset().mockResolvedValue({ success: true, data: unsigned });
  state.ensure.mockReset().mockResolvedValue({
    success: true,
    data: {
      ...unsigned,
      status: 'sent',
      needsNationality: false,
      needsIdDetails: false,
      needsActivity: false,
    },
  });
});
afterEach(async () => {
  if (current) await tr.act(async () => current?.unmount());
  current = null;
  clearDashboardDataCache();
  vi.useRealTimers();
});

describe('AgentAgreementScreen saved activity', () => {
  it.each([
    ['commercial', '2026-12-27T10:00:00Z', 'business_development'],
    ['delivery', '2026-12-27T10:00:00Z', 'courier'],
    ['both', '2026-12-27T10:00:00Z', 'both'],
    // Non-default choices made before focus_confirmed_at existed.
    ['commercial', null, 'business_development'],
    ['delivery', null, 'courier'],
  ])(
    'uses saved focus %s (confirmed: %s) without asking again',
    async (focus, confirmed, activity) => {
      profile({ id: 'agent-1', focus, focus_confirmed_at: confirmed });
      await mount();

      expect(activityVisible()).toBe(false);
      expect(sendButton().props.disabled).toBe(true);
      await fillDetails();
      expect(sendButton().props.disabled).toBe(false);
      await send();

      expect(state.ensure).toHaveBeenCalledTimes(1);
      expect(state.ensure).toHaveBeenCalledWith(
        expect.objectContaining({
          activity,
          nationality: 'Canada',
          idNumber: 'AB123',
        })
      );
      expect(state.getMe).toHaveBeenCalledTimes(1);
      expect(state.status).toHaveBeenCalledTimes(1);
    }
  );

  it.each([
    [
      'default focus never chosen',
      { id: 'agent-1', focus: 'both', focus_confirmed_at: null },
    ],
    ['missing focus', { id: 'agent-1' }],
    ['null focus', { id: 'agent-1', focus: null, focus_confirmed_at: null }],
    [
      'unknown focus',
      { id: 'agent-1', focus: 'unknown', focus_confirmed_at: '2026-12-27' },
    ],
  ])(
    'asks for an activity when there is no saved focus: %s',
    async (_name, agent) => {
      profile(agent);
      await mount();
      await fillDetails();

      expect(activityVisible()).toBe(true);
      expect(sendButton().props.disabled).toBe(true);
      await tr.act(async () => {
        find('RadioGroup')[0].props.onValueChange('courier');
      });
      expect(sendButton().props.disabled).toBe(false);
      await send();
      expect(state.ensure).toHaveBeenCalledWith(
        expect.objectContaining({ activity: 'courier' })
      );
    }
  );

  it('hides the selector and blocks sending until the profile loads', async () => {
    let resolve!: (value: unknown) => void;
    state.getMe.mockReturnValue(
      new Promise((r) => {
        resolve = r;
      })
    );
    await mount();
    await fillDetails();

    expect(activityVisible()).toBe(false);
    expect(sendButton().props.disabled).toBe(true);

    await tr.act(async () => {
      resolve({
        success: true,
        user: user({
          id: 'agent-1',
          focus: 'delivery',
          focus_confirmed_at: '2026-12-27',
        }),
      });
    });
    expect(activityVisible()).toBe(false);
    expect(sendButton().props.disabled).toBe(false);
  });

  it('falls back to the selector if the profile cannot be loaded', async () => {
    state.getMe.mockRejectedValue(new Error('offline'));
    await mount();
    expect(activityVisible()).toBe(true);
  });

  it('uses a focus saved on another screen when returning, without refetching the profile', async () => {
    profile({ id: 'agent-1', focus: 'both', focus_confirmed_at: null });
    await mount();
    expect(activityVisible()).toBe(true);

    setProfileMeCache({
      me: user({
        id: 'agent-1',
        focus: 'delivery',
        focus_confirmed_at: '2026-12-27',
      }),
      auth0User: undefined,
    });
    await tr.act(async () => {
      state.focusCallbacks.forEach((cb) => cb());
    });
    expect(activityVisible()).toBe(false);
    expect(state.getMe).toHaveBeenCalledTimes(1);
  });

  it('does not load the profile when the agreement is already sent', async () => {
    state.status.mockResolvedValue({
      success: true,
      data: {
        ...unsigned,
        status: 'sent',
        needsNationality: false,
        needsIdNumber: false,
        needsIdDetails: false,
        needsActivity: false,
      },
    });
    await mount();
    expect(activityVisible()).toBe(false);
    expect(state.getMe).not.toHaveBeenCalled();
  });
});

describe('AgentAgreementScreen date pickers', () => {
  it.each(['ios', 'android'])(
    'selects ID dates and submits YYYY-MM-DD on %s',
    async (platform) => {
      state.platform = platform;
      profile({
        id: 'agent-1',
        focus: 'delivery',
        focus_confirmed_at: '2026-12-27',
      });
      await mount();

      expect(find('TextInput').map((n) => n.props.label)).toEqual([
        'ID number',
      ]);
      expect(
        byId('agent-agreement-id-issue-date').props.accessibilityLabel
      ).toBe('Issue date, Choose a date');
      await fillDetails();

      expect(
        byId('agent-agreement-id-issue-date').props.accessibilityLabel
      ).toBe('Issue date, January 15, 2020');
      expect(byId('agent-agreement-id-expiry').props.accessibilityLabel).toBe(
        'Expiry date, January 15, 2030'
      );
      expect(find('Modal')).toHaveLength(0);
      await send();
      expect(state.ensure).toHaveBeenCalledWith(
        expect.objectContaining({
          idIssueDate: '2020-01-15',
          idExpiryDate: '2030-01-15',
        })
      );
    }
  );

  it('prevents future issue dates and expiry dates before the issue date', async () => {
    profile({
      id: 'agent-1',
      focus: 'delivery',
      focus_confirmed_at: '2026-12-27',
    });
    await mount();

    await press('agent-agreement-id-issue-date');
    expect(byId('date-picker-day-2026-12-27').props.disabled).toBe(false);
    expect(byId('date-picker-day-2026-12-28').props.disabled).toBe(true);
    expect(byId('date-picker-next').props.disabled).toBe(true);
    await press('date-picker-cancel');
    expect(byId('agent-agreement-id-issue-date').props.accessibilityLabel).toBe(
      'Issue date, Choose a date'
    );

    await pickDate('agent-agreement-id-issue-date', '2020-01-15');
    await pickDate('agent-agreement-id-expiry', '2020-01-20');
    await press('agent-agreement-id-expiry');
    expect(byId('date-picker-day-2020-01-14').props.disabled).toBe(true);
    expect(byId('date-picker-day-2020-01-15').props.disabled).toBe(false);
    expect(byId('date-picker-previous').props.disabled).toBe(true);
    await press('date-picker-cancel');

    await pickDate('agent-agreement-id-issue-date', '2020-02-01');
    expect(
      find(
        'Text',
        (n) =>
          n.props.children ===
          'The expiry date must be on or after the issue date.'
      )
    ).toHaveLength(1);
    expect(sendButton().props.disabled).toBe(true);
  });

  it('shows French labels, months, and dates', async () => {
    state.language = 'fr';
    profile({
      id: 'agent-1',
      focus: 'delivery',
      focus_confirmed_at: '2026-12-27',
    });
    await mount();
    await pickDate('agent-agreement-id-issue-date', '2024-02-29');
    expect(byId('agent-agreement-id-issue-date').props.accessibilityLabel).toBe(
      'Date d’émission, 29 février 2024'
    );
    await press('agent-agreement-id-issue-date');
    expect(byId('date-picker-previous').props.accessibilityLabel).toBe(
      'Mois précédent'
    );
    expect(
      find('Text', (n) => n.props.children === 'Février 2024')
    ).toHaveLength(1);
    expect(
      find('Text', (n) => n.props.children === 'L').length
    ).toBeGreaterThan(0);
  });
});

describe('AgentAgreementScreen cached profile', () => {
  it('uses the cached profile when a background refresh fails', async () => {
    setProfileMeCache({
      me: user({ id: 'agent-1', focus: 'commercial', focus_confirmed_at: '2026-12-27' }),
      auth0User: undefined,
    });
    state.getMe.mockRejectedValue(new Error('offline'));
    await mount();
    expect(activityVisible()).toBe(false);
    await fillDetails();
    expect(sendButton().props.disabled).toBe(false);
    await send();
    expect(state.ensure).toHaveBeenCalledWith(
      expect.objectContaining({ activity: 'business_development' })
    );
  });
});
