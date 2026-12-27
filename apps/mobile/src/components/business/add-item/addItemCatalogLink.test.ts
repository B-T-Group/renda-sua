import { beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../i18n/locales/en.json';
import fr from '../../../i18n/locales/fr.json';

const state = vi.hoisted(() => ({
  lang: 'en' as 'en' | 'fr',
  hooks: [] as unknown[],
  cursor: 0,
}));

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  const useState = (initial: unknown) => {
    const i = state.cursor++;
    if (!(i in state.hooks)) {
      state.hooks[i] =
        typeof initial === 'function' ? (initial as () => unknown)() : initial;
    }
    return [
      state.hooks[i],
      (next: unknown) => {
        state.hooks[i] =
          typeof next === 'function'
            ? (next as (prev: unknown) => unknown)(state.hooks[i])
            : next;
      },
    ];
  };
  const mocked = {
    ...actual,
    useState,
    useEffect: () => undefined,
    useRef: (initial: unknown) => {
      const i = state.cursor++;
      if (!(i in state.hooks)) state.hooks[i] = { current: initial };
      return state.hooks[i];
    },
  };
  return { ...mocked, default: mocked };
});

vi.mock('react-native', () => ({
  Image: 'Image',
  Modal: 'Modal',
  Pressable: 'Pressable',
  View: 'View',
  ScrollView: 'ScrollView',
  KeyboardAvoidingView: 'KeyboardAvoidingView',
  Platform: { OS: 'ios' },
  StyleSheet: { create: (s: unknown) => s, hairlineWidth: 1, absoluteFill: {} },
  useWindowDimensions: () => ({ width: 390, height: 844 }),
}));
vi.mock('react-native-paper', () => ({
  Button: 'Button',
  Text: 'Text',
  TextInput: 'TextInput',
  Icon: 'Icon',
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: string, options?: Record<string, unknown>) => {
      const dict: unknown = state.lang === 'fr' ? fr : en;
      const value = key
        .split('.')
        .reduce<unknown>(
          (acc, k) => (acc as Record<string, unknown> | undefined)?.[k],
          dict
        );
      const text = typeof value === 'string' ? value : fallback ?? key;
      return text.replace(/\{\{(\w+)\}\}/g, (_, k: string) =>
        String(options?.[k] ?? '')
      );
    },
  }),
}));
vi.mock('../../../contexts/ThemeContext', () => ({
  useTheme: () => ({
    colors: {
      text: { primary: '#000', secondary: '#555' },
      primary: { main: '#0A4FB5', contrast: '#fff' },
      primaryHover: '#0A4FB514',
      primaryTint: '#D6E4F7',
      surface: '#fff',
      divider: '#ddd',
    },
    spacing: { xs: 4, sm: 8, md: 12, lg: 16 },
    borderRadius: { md: 8, card: 12 },
    shadows: { sm: {} },
    swiftRadius: { button: {} },
  }),
}));
vi.mock('../images/ImageCleanupKindChips', () => ({
  ImageCleanupKindChips: 'ImageCleanupKindChips',
  ImageCleanupKindLegend: 'ImageCleanupKindLegend',
}));
vi.mock('../../illustrations/ProductPhotoTipsIllustration', () => ({
  ProductPhotoTipsIllustration: 'ProductPhotoTipsIllustration',
}));
vi.mock('../../layout/KeyboardAwareScrollView', () => ({
  KeyboardAwareScrollView: 'KeyboardAwareScrollView',
}));
vi.mock('../../common/StatusPill', () => ({ StatusPill: 'StatusPill' }));

import {
  AddItemUploadStep,
  type AddItemUploadStepProps,
} from './AddItemUploadStep';
import { PhotoAngleGuidelines } from './PhotoAngleGuidelines';
import { AddItemPhotoDetailsTip } from './AddItemPhotoDetailsTip';
type Node = {
  type: unknown;
  props: Record<string, unknown> & { children?: unknown };
};

function collect(node: unknown, out: Node[] = []): Node[] {
  if (Array.isArray(node)) {
    node.forEach((n) => collect(n, out));
    return out;
  }
  if (!node || typeof node !== 'object' || !('props' in node)) return out;
  const el = node as Node;
  if (el.type === AddItemPhotoDetailsTip || el.type === PhotoAngleGuidelines) {
    const fn = el.type as (p: unknown) => unknown;
    return collect(fn(el.props), out);
  }
  out.push(el);
  collect(el.props.children, out);
  return out;
}

function textOf(node: unknown): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (!node || typeof node !== 'object' || !('props' in node)) return '';
  return textOf((node as Node).props.children);
}

function resetHooks() {
  state.hooks = [];
  state.cursor = 0;
}

function upload(overrides: Partial<AddItemUploadStepProps> = {}) {
  resetHooks();
  const props: AddItemUploadStepProps = {
    assets: [],
    busy: false,
    profileLoading: false,
    canContinue: false,
    onPick: vi.fn(),
    onTakePhoto: vi.fn(),
    onRemove: vi.fn(),
    onSetMain: vi.fn(),
    onContinue: vi.fn(),
    ...overrides,
  };
  return collect(AddItemUploadStep(props));
}

const byId = (nodes: Node[], id: string) =>
  nodes.find((n) => n.props.testID === id);
const byText = (nodes: Node[], text: string) =>
  nodes.find(
    (n) => textOf(n) === text && (n.type === 'Text' || n.type === 'Button')
  );

function press(node: Node | undefined) {
  expect(node).toBeTruthy();
  (node!.props.onPress as () => void)();
}

beforeEach(() => {
  state.lang = 'en';
  resetHooks();
});

describe('photo step catalog link', () => {
  it.each([
    {
      lang: 'en' as const,
      or: 'or',
      prompt: 'Already have an online catalog?',
      link: 'Import from a link',
      choose: 'Choose images',
    },
    {
      lang: 'fr' as const,
      or: 'ou',
      prompt: 'Vous avez déjà un catalogue en ligne ?',
      link: 'Importer depuis un lien',
      choose: 'Choisir des images',
    },
  ])('shows the $lang catalog link below the photo buttons on Step 1', (c) => {
    state.lang = c.lang;
    const nodes = upload({ onImportFromUrl: vi.fn() });
    const section = byId(nodes, 'add-item-import-from-url-section');
    expect(section).toBeTruthy();
    const inside = collect(section);
    expect(byText(inside, c.or)).toBeTruthy();
    expect(byText(inside, c.prompt)).toBeTruthy();
    expect(byText(inside, c.link + ' →')).toBeTruthy();
    expect(
      inside.some((n) => n.type === 'Icon' && n.props.source === 'link-variant')
    ).toBe(true);
    const action = byId(nodes, 'add-item-import-from-url');
    expect(action?.props.accessibilityRole).toBe('link');
    expect(action?.props.accessibilityLabel).toBe(c.link);

    const chooseIndex = nodes.indexOf(byText(nodes, c.choose)!);
    expect(chooseIndex).toBeGreaterThanOrEqual(0);
    expect(nodes.indexOf(section!)).toBeGreaterThan(chooseIndex);
  });

  it('opens URL import when the catalog link is pressed', () => {
    const onImportFromUrl = vi.fn();
    const onPick = vi.fn();
    const onTakePhoto = vi.fn();
    const onContinue = vi.fn();
    const nodes = upload({ onImportFromUrl, onPick, onTakePhoto, onContinue });
    press(byId(nodes, 'add-item-import-from-url'));
    expect(onImportFromUrl).toHaveBeenCalledTimes(1);
    expect(onPick).not.toHaveBeenCalled();
    expect(onTakePhoto).not.toHaveBeenCalled();
    expect(onContinue).not.toHaveBeenCalled();
  });

  it.each([
    { name: 'empty', assets: [] },
    {
      name: 'with photos',
      assets: [{ uri: 'file:///photo.jpg', width: 100, height: 100 }],
    },
  ])('hides the catalog link when no callback is provided ($name)', (c) => {
    const nodes = upload({ assets: c.assets });
    expect(byId(nodes, 'add-item-import-from-url-section')).toBeUndefined();
    expect(byId(nodes, 'add-item-import-from-url')).toBeUndefined();
    expect(byText(nodes, 'Already have an online catalog?')).toBeUndefined();
    expect(byText(nodes, 'Import from a link →')).toBeUndefined();
    expect(byText(nodes, 'or')).toBeUndefined();
  });

  it('disables the catalog link while the photo step is busy', () => {
    const onImportFromUrl = vi.fn();
    const nodes = upload({ onImportFromUrl, busy: true });
    const action = byId(nodes, 'add-item-import-from-url');
    expect(action?.props.disabled).toBe(true);
    expect(action?.props.accessibilityState).toEqual({ disabled: true });
  });
});
