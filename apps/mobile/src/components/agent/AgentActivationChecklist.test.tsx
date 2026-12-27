import Module from 'node:module';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  storage: new Map<string, string>(),
  navigate: vi.fn(),
  getVehicles: vi.fn(),
  saveVehicle: vi.fn(),
  setAvailability: vi.fn(),
  location: null as null | Record<string, any>,
  locationGranted: vi.fn(),
}));

vi.mock('react-native', () => ({
  Linking: { openSettings: vi.fn() },
  Pressable: 'Pressable',
  View: 'View',
  StyleSheet: { create: (s: unknown) => s },
}));
vi.mock('react-native-paper', () => ({
  ActivityIndicator: 'ActivityIndicator',
  Button: 'Button',
  Text: 'Text',
}));
vi.mock('@expo/vector-icons/MaterialCommunityIcons', () => ({
  default: 'Icon',
}));
vi.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: m.navigate }),
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: unknown) => {
      if (typeof fallback === 'string') return fallback;
      const opts = (fallback ?? {}) as Record<string, unknown>;
      const value = String(opts.defaultValue ?? key);
      return value.replace(/\{\{(\w+)\}\}/g, (_, k: string) =>
        String(opts[k] ?? '')
      );
    },
  }),
}));
vi.mock('../../contexts/ThemeContext', () => ({
  useTheme: () => ({
    colors: {
      divider: '#ddd',
      error: { main: '#f00' },
      primary: { main: '#00f', light: '#88f', contrast: '#fff' },
      primaryTint: '#eef',
      success: { main: '#0a0' },
      surface: '#fff',
      text: { primary: '#000', secondary: '#555' },
    },
    shadows: { sm: {} },
    swiftRadius: { card: {} },
    spacing: { md: 16 },
  }),
}));
vi.mock('../../contexts/AgentLocationContext', () => ({
  useAgentLocationOptional: () => m.location,
}));
vi.mock('../../utils/agentLocationFeatures', () => ({
  isOsForegroundLocationGranted: () => m.locationGranted(),
}));
vi.mock('../../hooks/useAgentAvailability', () => ({
  notifyAgentAvailabilityChanged: vi.fn(),
}));
vi.mock('../../utils/ftueAnalytics', () => ({
  trackChecklistStepCompleted: vi.fn(),
  trackChecklistViewed: vi.fn(),
}));
vi.mock('../../services/agentApi', () => ({
  agentApi: {
    agents: {
      setAvailability: (...args: unknown[]) => m.setAvailability(...args),
    },
  },
}));
vi.mock('../../services/agentVehicleApi', () => ({
  getCachedVehicleTypes: () => null,
  getVehicleTypes: () => m.getVehicles(),
  saveAgentVehicle: (...args: unknown[]) => m.saveVehicle(...args),
}));
vi.mock('../../services/storage/StorageService', () => ({
  default: {
    getString: async (key: string) => m.storage.get(key) ?? null,
    setString: async (key: string, value: string) => {
      m.storage.set(key, value);
    },
    getObject: async (key: string) => {
      const value = m.storage.get(key);
      return value ? JSON.parse(value) : null;
    },
    setObject: async (key: string, value: unknown) => {
      m.storage.set(key, JSON.stringify(value));
    },
  },
}));

import {
  AgentActivationChecklist,
  type AgentActivationChecklistProps,
} from './AgentActivationChecklist';
import {
  resetAgentActivationProgressCache,
  updateAgentActivationProgress,
} from '../../utils/agentActivationStorage';

type Node = {
  type: unknown;
  props: Record<string, any>;
  children: Array<Node | string> | null;
  findAll: (fn: (n: Node) => boolean) => Node[];
};
type Renderer = {
  root: Node;
  update: (el: React.ReactElement) => void;
  unmount: () => void;
  toJSON: () => unknown;
};
const tr = Module.createRequire(import.meta.url)('react-test-renderer') as {
  create: (el: React.ReactElement) => Renderer;
  act: (cb: () => void | Promise<void>) => Promise<void>;
};

function textOf(n: Node | string): string {
  if (typeof n === 'string') return n;
  return (n.children ?? []).map(textOf).join('');
}

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

let renderer: Renderer | null = null;
let props: AgentActivationChecklistProps;

function baseProps(): AgentActivationChecklistProps {
  return {
    userId: 'user-1',
    agentId: 'agent-1',
    vehicleTypeId: 'other',
    isVerified: false,
    idDocumentStatus: 'missing',
    verificationLoading: false,
    verificationError: null,
    isStripeRail: true,
    stripeReady: false,
    stripeSettled: true,
    stripeError: null,
    hasVerifiedPhone: false,
    phonesSettled: true,
    phonesError: null,
    onSetupStripe: vi.fn(async () => true),
    onSetupMobileMoney: vi.fn(),
    onRefresh: vi.fn(async () => undefined),
    onVehicleSaved: vi.fn(),
    onVisibilityChange: vi.fn(),
  };
}

async function mount(overrides: Partial<AgentActivationChecklistProps> = {}) {
  props = { ...baseProps(), ...overrides };
  await tr.act(async () => {
    renderer = tr.create(<AgentActivationChecklist {...props} />);
  });
}
async function update(overrides: Partial<AgentActivationChecklistProps>) {
  props = { ...props, ...overrides };
  await tr.act(async () => {
    renderer!.update(<AgentActivationChecklist {...props} />);
  });
}
function content() {
  return renderer!.root
    .findAll((n) => n.type === 'Text')
    .map(textOf)
    .join('\n');
}
function primary() {
  return renderer!.root.findAll(
    (n) => n.type === 'Button' && n.props.testID === 'agent-activation-primary'
  )[0];
}
function byTestId(id: string) {
  return renderer!.root.findAll((n) => n.props?.testID === id)[0];
}
async function press(node: Node) {
  await tr.act(async () => {
    await node.props.onPress();
  });
}

beforeEach(() => {
  m.storage.clear();
  resetAgentActivationProgressCache();
  m.navigate.mockReset();
  m.location = null;
  m.locationGranted.mockReset().mockResolvedValue(true);
  m.getVehicles.mockReset().mockResolvedValue([
    { id: 'other', comment: 'Other' },
    { id: 'wheeler_2', comment: '2 Wheeler' },
    { id: 'van', comment: 'Van' },
  ]);
  m.saveVehicle
    .mockReset()
    .mockImplementation(async (_id: string, vehicle: string) => vehicle);
  m.setAvailability
    .mockReset()
    .mockResolvedValue({ success: true, agent: { is_available: true } });
});

afterEach(async () => {
  if (renderer) {
    await tr.act(async () => renderer!.unmount());
    renderer = null;
  }
});

describe('AgentActivationChecklist', () => {
  it('guides a Stripe agent through payouts, vehicle, and availability', async () => {
    await mount();
    expect(content()).toContain('Step 1 of 3');
    expect(content()).not.toContain('Complete your first delivery');
    expect(m.getVehicles).not.toHaveBeenCalled();

    await press(primary());
    expect(props.onSetupStripe).toHaveBeenCalledTimes(1);
    expect(m.navigate).not.toHaveBeenCalled();

    await update({ stripeReady: true });
    expect(content()).toContain('Step 2 of 3');
    expect(content()).toContain('Bicycle or motorcycle');
    expect(m.getVehicles).toHaveBeenCalledTimes(1);
    expect(primary().props.disabled).toBe(true);

    await press(byTestId('agent-vehicle-wheeler_2'));
    await press(primary());
    expect(m.saveVehicle).toHaveBeenCalledWith('agent-1', 'wheeler_2');
    expect(props.onVehicleSaved).toHaveBeenCalledWith('wheeler_2');
    expect(content()).toContain('Step 3 of 3');

    await press(primary());
    expect(m.setAvailability).toHaveBeenCalledWith(true);
    expect(renderer!.toJSON()).toBeNull();
    expect(props.onVisibilityChange).toHaveBeenLastCalledWith('hidden');
    expect(m.navigate).not.toHaveBeenCalled();
  });

  it('keeps identity verification for Mobile Money and opens Mobile Money payout setup', async () => {
    await mount({ isStripeRail: false });
    expect(content()).toContain('Step 1 of 4');
    await press(primary());
    expect(m.navigate).toHaveBeenCalledWith('Documents');
    m.navigate.mockClear();

    await update({ idDocumentStatus: 'pending' });
    expect(textOf(primary())).toBe('Check status');
    await press(primary());
    expect(props.onRefresh).toHaveBeenCalledTimes(1);

    await update({ idDocumentStatus: 'approved' });
    expect(content()).toContain('Step 2 of 4');
    await press(primary());
    expect(props.onSetupMobileMoney).toHaveBeenCalledTimes(1);
    expect(props.onSetupStripe).not.toHaveBeenCalled();
    expect(m.navigate).not.toHaveBeenCalled();

    await update({ hasVerifiedPhone: true });
    expect(content()).toContain('Step 3 of 4');
  });

  it('shows an inline error when payout setup fails', async () => {
    await mount({ onSetupStripe: vi.fn(async () => false) });
    await press(primary());
    expect(content()).toContain('Could not open payout setup.');
    expect(content()).toContain('Step 1 of 3');
  });

  it('persists an explicit confirmation of Other across remounts', async () => {
    await mount({ stripeReady: true, vehicleTypeId: 'other' });
    expect(content()).toContain('Step 2 of 3');
    await press(byTestId('agent-vehicle-other'));
    await press(primary());
    expect(m.saveVehicle).toHaveBeenCalledWith('agent-1', 'other');
    expect(content()).toContain('Step 3 of 3');

    await tr.act(async () => renderer!.unmount());
    renderer = null;
    resetAgentActivationProgressCache();
    await mount({ stripeReady: true, vehicleTypeId: 'other' });
    expect(content()).toContain('Step 3 of 3');

    await tr.act(async () => renderer!.unmount());
    renderer = null;
    await mount({
      userId: 'user-2',
      stripeReady: true,
      vehicleTypeId: 'other',
    });
    expect(content()).toContain('Step 2 of 3');
  });

  it('retries loading vehicles and stays on the step when saving fails', async () => {
    let rejectLoad: (e: Error) => void = () => undefined;
    m.getVehicles.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectLoad = reject;
        })
    );
    await mount({ stripeReady: true });
    expect(content()).toContain('Loading vehicles…');
    await tr.act(async () => rejectLoad(new Error('network')));
    expect(content()).toContain('Could not load vehicles.');

    const retry = renderer!.root.findAll(
      (n) => n.type === 'Button' && textOf(n) === 'Try again'
    )[0];
    await press(retry);
    expect(m.getVehicles).toHaveBeenCalledTimes(2);

    m.saveVehicle.mockRejectedValueOnce(new Error('network'));
    await press(byTestId('agent-vehicle-van'));
    await press(primary());
    expect(content()).toContain('Could not save your vehicle.');
    expect(content()).toContain('Step 2 of 3');

    await press(primary());
    expect(content()).toContain('Step 3 of 3');
  });

  it('shows an availability error and only completes after a successful retry', async () => {
    m.setAvailability.mockRejectedValueOnce(new Error('network'));
    await mount({ stripeReady: true, vehicleTypeId: 'van' });
    expect(m.getVehicles).not.toHaveBeenCalled();

    await press(primary());
    expect(content()).toContain('Could not make you available.');
    expect(content()).toContain('Step 3 of 3');
    expect(m.navigate).not.toHaveBeenCalled();

    m.setAvailability.mockResolvedValueOnce({ success: false });
    await press(primary());
    expect(content()).toContain('Could not make you available.');

    await press(primary());
    expect(renderer!.toJSON()).toBeNull();
  });

  it('asks for location before going available and offers settings if declined', async () => {
    const prompt = vi
      .fn()
      .mockResolvedValueOnce('declined')
      .mockResolvedValueOnce('completed');
    m.location = {
      enabled: true,
      consent: 'deferred',
      consentLoading: false,
      isTrackingActive: false,
      promptPermissionsWithDisclosure: prompt,
    };
    await mount({ stripeReady: true, vehicleTypeId: 'van' });
    await press(primary());
    expect(m.setAvailability).not.toHaveBeenCalled();
    expect(content()).toContain('Location sharing is still off.');

    const settings = renderer!.root.findAll(
      (n) => n.type === 'Button' && textOf(n) === 'Open location settings'
    )[0];
    await press(settings);
    expect(m.navigate).toHaveBeenCalledWith('AgentLocationTracking');

    await press(primary());
    expect(m.setAvailability).toHaveBeenCalledWith(true);
    expect(renderer!.toJSON()).toBeNull();
  });

  it('does not fetch vehicles while the checklist is loading', async () => {
    await updateAgentActivationProgress('user-1', { started: true });
    await mount({ stripeReady: true, stripeSettled: false });
    expect(renderer!.toJSON()).toBeNull();
    expect(m.getVehicles).not.toHaveBeenCalled();
  });
});
