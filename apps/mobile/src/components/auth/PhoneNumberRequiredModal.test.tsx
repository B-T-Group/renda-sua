(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
import Module from 'node:module';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  dismiss: vi.fn(),
  save: vi.fn(),
  back: null as null | (() => boolean),
}));

vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  StyleSheet: { create: (s: unknown) => s, absoluteFill: {} },
  View: 'View',
  Pressable: 'Pressable',
  KeyboardAvoidingView: 'KeyboardAvoidingView',
  Modal: (props: { visible: boolean; children?: React.ReactNode }) =>
    props.visible ? React.createElement('Modal', props, props.children) : null,
  Keyboard: { dismiss: mocks.dismiss },
  BackHandler: {
    addEventListener: (_: string, cb: () => boolean) => {
      mocks.back = cb;
      return {
        remove: () => {
          mocks.back = null;
        },
      };
    },
  },
}));
vi.mock('react-native-paper', () => ({
  Text: 'Text',
  Portal: ({ children }: { children?: React.ReactNode }) => children,
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ i18n: { language: 'fr' } }),
}));
vi.mock('../PhoneNumberInput', () => ({ default: 'PhoneNumberInput' }));
vi.mock('../../hooks/useProfileMe', () => ({
  useProfileMe: () => ({ me: { country: 'CM' } }),
}));
vi.mock('../../utils/deviceDefaultCountry', () => ({
  pickDefaultPhoneCountry: () => 'CM',
}));
vi.mock('../../utils/phoneLoginUsername', () => ({
  nationalDigitsToE164: (_: string, digits: string) =>
    digits ? '+237' + digits : null,
}));
vi.mock('../../services/agentApi', () => ({
  agentApi: { users: { setMyPhone: mocks.save } },
}));

import { PhoneNumberRequiredModal } from './PhoneNumberRequiredModal';
import {
  consumeSocialAddPhonePrompt,
  emitPhoneNumberRequired,
  finishSocialAddPhonePrompt,
  isSocialAddPhonePromptActive,
  markSocialAddPhonePrompt,
} from '../../utils/phoneNumberRequiredEvents';

type Node = {
  type: unknown;
  props: Record<string, any>;
  children: Array<Node | string> | null;
  parent: Node | null;
  findAll: (fn: (n: Node) => boolean) => Node[];
};
type Renderer = { root: Node; unmount: () => void };
const tr = Module.createRequire(import.meta.url)('react-test-renderer') as {
  create: (el: React.ReactElement) => Renderer;
  act: (cb: () => void | Promise<void>) => Promise<void>;
};

let renderer: Renderer | null = null;
const find = (fn: (n: Node) => boolean) =>
  renderer
    ? renderer.root.findAll((n) => typeof n.type === 'string' && fn(n))
    : [];
const byId = (id: string) => find((n) => n.props.testID === id)[0];
const button = (label: string) =>
  find(
    (n) =>
      n.type === 'Pressable' &&
      n.children?.some(
        (c) => typeof c !== 'string' && c.children?.includes(label)
      )
  )[0];

async function openSocial() {
  await tr.act(async () => {
    renderer = tr.create(<PhoneNumberRequiredModal />);
  });
  await tr.act(async () => {
    markSocialAddPhonePrompt();
  });
}

async function settle() {
  await tr.act(async () => {
    vi.advanceTimersByTime(600);
  });
}

describe('optional social signup phone prompt (iOS)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });
  afterEach(async () => {
    await tr.act(async () => renderer?.unmount());
    renderer = null;
    consumeSocialAddPhonePrompt();
    finishSocialAddPhonePrompt();
    vi.useRealTimers();
  });

  it.each(['skip', 'backdrop', 'back', 'save'] as const)(
    'removes the entire overlay after %s and releases the next prompt',
    async (path) => {
      await openSocial();
      expect(byId('social-phone-prompt')).toBeUndefined();
      expect(isSocialAddPhonePromptActive()).toBe(true);
      await settle();
      expect(byId('social-phone-prompt')).toBeDefined();
      expect(find((n) => n.type === 'Modal')).toHaveLength(0);

      mocks.dismiss.mockClear();
      await tr.act(async () => {
        if (path === 'skip') button('Passer').props.onPress();
        if (path === 'backdrop') byId('social-phone-backdrop').props.onPress();
        if (path === 'back') expect(mocks.back?.()).toBe(true);
        if (path === 'save') {
          find(
            (n) => n.type === 'PhoneNumberInput'
          )[0].props.onNationalDigitsChange('670000000');
        }
      });
      if (path === 'save') {
        mocks.save.mockResolvedValueOnce({ success: true });
        await tr.act(async () => button('Enregistrer').props.onPress());
        expect(mocks.save).toHaveBeenCalledWith({
          phoneNumber: '+237670000000',
        });
      }

      expect(byId('social-phone-prompt')).toBeUndefined();
      expect(byId('social-phone-backdrop')).toBeUndefined();
      expect(mocks.dismiss).toHaveBeenCalled();
      expect(mocks.back).toBeNull();
      expect(isSocialAddPhonePromptActive()).toBe(false);
    }
  );

  it('keeps the required purchase prompt as a native modal', async () => {
    await tr.act(async () => {
      renderer = tr.create(<PhoneNumberRequiredModal />);
    });
    await tr.act(async () => emitPhoneNumberRequired('purchase'));
    expect(find((n) => n.type === 'Modal')).toHaveLength(1);
    await tr.act(async () => button('Annuler').props.onPress());
    expect(find((n) => n.type === 'Modal')).toHaveLength(0);
  });
});
