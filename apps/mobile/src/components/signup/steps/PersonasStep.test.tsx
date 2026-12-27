import Module from 'node:module';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', async () => {
  const ReactModule = await import('react');
  return {
    LayoutAnimation: {
      configureLayoutAnimation: () => undefined,
      configureNext: () => undefined,
    },
    Platform: {
      OS: 'ios',
      select: (o: Record<string, unknown>) => o.ios ?? o.default,
    },
    Pressable: 'Pressable',
    StyleSheet: {
      create: (s: unknown) => s,
      flatten: (s: unknown) =>
        Array.isArray(s)
          ? Object.assign({}, ...s.filter(Boolean).map((x) => (Array.isArray(x) ? {} : x)))
          : s ?? {},
      hairlineWidth: 1,
    },
    Text: 'Text',
    TextInput: ReactModule.forwardRef(function MockTextInput(props, _ref) {
      return ReactModule.createElement('TextInput', props as Record<string, unknown>);
    }),
    UIManager: {},
    View: 'View',
  };
});
vi.mock('react-native-paper', async () => {
  const ReactModule = await import('react');
  const TextInput = Object.assign(
    ReactModule.forwardRef(function PaperInput(props, _ref) {
      return ReactModule.createElement('TextInput', props as Record<string, unknown>);
    }),
    { Icon: 'Icon' }
  );
  return {
    ActivityIndicator: 'ActivityIndicator',
    Text: 'Text',
    TextInput,
  };
});
// Return the French copy so the assertions cover the longer FR taglines.
const FR: Record<string, string> = {
  'signup.benefits.client.tagline': 'Achetez près de chez vous · suivez vos commandes',
  'signup.benefits.agent.tagline': 'Livrez à votre rythme · soyez payé',
  'signup.benefits.business.tagline': 'Listez des produits · gérez vos commandes',
};
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    i18n: { language: 'fr' },
    t: (key: string, fallback?: unknown) =>
      FR[key] ?? (typeof fallback === 'string' ? fallback : key),
  }),
}));
vi.mock('@expo/vector-icons/MaterialCommunityIcons', () => ({
  default: 'Icon',
}));
vi.mock('@/hooks/useAgentReferralLookup', () => ({
  useAgentReferralLookup: () => ({ result: null, loading: false, error: null }),
}));
vi.mock('../../../contexts/ThemeContext', () => ({
  useTheme: () => ({
    colors: {
      divider: '#ddd',
      error: { main: '#f00' },
      primary: { main: '#00f' },
      success: { main: '#0a0' },
      surface: '#fff',
      text: { primary: '#000', secondary: '#555', disabled: '#999' },
    },
    borderRadius: { lg: 16 },
    spacing: { md: 12 },
  }),
}));

import { PersonasStep } from './PersonasStep';

type Node = {
  type: unknown;
  props: Record<string, unknown>;
  children: Array<Node | string> | null;
  findAll: (fn: (n: Node) => boolean) => Node[];
};
type Renderer = { root: Node; unmount: () => void };
const tr = Module.createRequire(import.meta.url)('react-test-renderer') as {
  create: (el: React.ReactElement) => Renderer;
  act: (cb: () => void | Promise<void>) => Promise<void>;
};

function textOf(n: Node): string {
  return (n.children ?? [])
    .map((c) => (typeof c === 'string' ? c : textOf(c)))
    .join('');
}

describe('PersonasStep persona taglines', () => {
  it('lets each persona subtitle wrap instead of truncating to one line', async () => {
    let renderer: Renderer | null = null;
    await tr.act(async () => {
      renderer = tr.create(
        <PersonasStep
          personas={['business']}
          businessName=""
          referralAgentCode=""
          onTogglePersona={() => undefined}
          onChangeBusinessName={() => undefined}
          onChangeReferralAgentCode={() => undefined}
        />
      );
    });
    const root = (renderer as unknown as Renderer).root;
    for (const tagline of Object.values(FR)) {
      const nodes = root.findAll(
        (n) => n.type === 'Text' && textOf(n) === tagline
      );
      expect(nodes.length, tagline).toBeGreaterThan(0);
      for (const node of nodes) {
        // No single-line clamp: the subtitle must be free to wrap onto a second line.
        expect(node.props.numberOfLines, tagline).toBeUndefined();
        expect(node.props.ellipsizeMode, tagline).toBeUndefined();
      }
    }
  });
});
