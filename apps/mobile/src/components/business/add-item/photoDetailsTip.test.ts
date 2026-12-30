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
import {
  AddItemExtraDetailsForm,
  type AddItemExtraDetailsFormProps,
} from './AddItemExtraDetailsForm';
import { AddItemPhotoDetailsTip } from './AddItemPhotoDetailsTip';
import { PhotoAngleGuidelines } from './PhotoAngleGuidelines';
import type { AiReviewFormValues } from './addItemFormValues';
import {
  EMPTY_PRESTEP,
  mergeSuggestionForm,
  saveSellerPhotoDetails,
  sellerAutofillHint,
} from '../../../utils/addItemPrestep';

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

function form(props: AddItemExtraDetailsFormProps) {
  state.cursor = 0;
  return collect(AddItemExtraDetailsForm(props));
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

const emptyForm: AiReviewFormValues = {
  name: '',
  description: '',
  categoryName: '',
  subCategoryName: '',
  brandName: '',
  price: '',
  quantity: '1',
  locationId: '',
  isUsed: false,
  initialDepositEnabled: false,
  initialDepositPercent: '',
  payAtPickupEnabled: true,
  shippingEnabled: false,
  shippingPrice: '',
};

beforeEach(() => {
  state.lang = 'en';
  resetHooks();
});

describe('photo step details tip', () => {
  it.each([
    {
      lang: 'en' as const,
      tip: 'Clear, well-lit photos of the product work best. Want to help our AI?',
      action: 'Add details →',
      take: 'Take a photo',
      tiles: ['Front', 'Side', 'Good light'],
    },
    {
      lang: 'fr' as const,
      tip: 'Des photos nettes et bien éclairées du produit donnent les meilleurs résultats. Vous voulez aider notre IA ?',
      action: 'Ajouter des détails →',
      take: 'Prendre une photo',
      tiles: ['Face', 'Côté', 'Bonne lumière'],
    },
  ])(
    'shows the $lang tip between the three tiles and the photo buttons',
    (c) => {
      state.lang = c.lang;
      const nodes = upload({ onAddDetails: vi.fn() });
      const tip = byId(nodes, 'add-item-photo-details-tip');
      expect(tip).toBeTruthy();
      expect(textOf(byText(nodes, c.tip))).toBe(c.tip);
      expect(byText(nodes, c.action)).toBeTruthy();

      const tipIndex = nodes.indexOf(tip!);
      for (const tile of c.tiles) {
        const index = nodes.findIndex(
          (n) => n.props.accessibilityLabel === tile
        );
        expect(index).toBeGreaterThanOrEqual(0);
        expect(index).toBeLessThan(tipIndex);
      }
      expect(nodes.indexOf(byText(nodes, c.take)!)).toBeGreaterThan(tipIndex);
      expect(c.tip + c.action).not.toContain("'");
    }
  );

  it('opens the details form from an accessible button on Step 1', () => {
    const onAddDetails = vi.fn();
    const onContinue = vi.fn();
    const nodes = upload({ onAddDetails, onContinue });
    const action = byId(nodes, 'add-item-photo-add-details');
    expect(action?.props.accessibilityRole).toBe('button');
    expect(action?.props.accessibilityLabel).toBe('Add details');
    press(action);
    expect(onAddDetails).toHaveBeenCalledTimes(1);
    expect(onContinue).not.toHaveBeenCalled();
  });

  it('leaves the rental photo step and its two-photo minimum unchanged', () => {
    const nodes = upload({ minPhotos: 2 });
    expect(byId(nodes, 'add-item-photo-details-tip')).toBeUndefined();
    expect(
      byText(nodes, 'At least 2 photos are required to continue.')
    ).toBeTruthy();
  });

  it('shows saved details and lets the merchant edit them after adding photos', () => {
    const onAddDetails = vi.fn();
    const nodes = upload({
      assets: [{ uri: 'file:///photo.jpg', width: 100, height: 100 }],
      onAddDetails,
      savedDetails: { name: 'Galaxy A15', details: 'Samsung, black' },
    });
    expect(
      byText(nodes, 'Details saved: Galaxy A15 — Samsung, black')
    ).toBeTruthy();
    expect(byText(nodes, 'Edit details →')).toBeTruthy();
    press(byId(nodes, 'add-item-photo-add-details'));
    expect(onAddDetails).toHaveBeenCalledTimes(1);
  });
});

describe('details form opened from the photo step', () => {
  it('saves a name and optional details when there is no photo', () => {
    const onSave = vi.fn();
    const onBack = vi.fn();
    const props = {
      fromPhotos: true,
      photoUri: undefined,
      onRetryWithDetails: onSave,
      onBackToPhotos: onBack,
    };
    let nodes = form(props);
    expect(byText(nodes, 'Tell us a bit more')).toBeTruthy();
    expect(nodes.some((n) => n.type === 'Image')).toBe(false);
    expect(byText(nodes, 'Retry with details')).toBeUndefined();
    expect(byId(nodes, 'autofill-retry-with-details-btn')?.props.disabled).toBe(
      true
    );

    (
      byId(nodes, 'autofill-extra-name-input')!.props.onChangeText as (
        v: string
      ) => void
    )('Galaxy A15');
    (
      byId(nodes, 'autofill-extra-details-input')!.props.onChangeText as (
        v: string
      ) => void
    )('Samsung, black');
    nodes = form(props);
    expect(byId(nodes, 'autofill-retry-with-details-btn')?.props.disabled).toBe(
      false
    );
    press(byText(nodes, 'Save details'));
    expect(onSave).toHaveBeenCalledWith({
      name: 'Galaxy A15',
      details: 'Samsung, black',
    });

    press(byId(nodes, 'photo-details-cancel-btn'));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('keeps the retry and manual actions after AI cannot autofill', () => {
    const nodes = form({ photoUri: 'file:///photo.jpg' });
    expect(nodes.some((n) => n.type === 'Image')).toBe(true);
    expect(byText(nodes, 'Retry with details')).toBeTruthy();
    expect(byText(nodes, 'Fill in manually')).toBeTruthy();
  });

  it('stores seller details, sends them as an AI hint and keeps the seller name', () => {
    expect(
      saveSellerPhotoDetails(emptyForm, EMPTY_PRESTEP, { name: '  ' })
    ).toBeNull();

    const saved = saveSellerPhotoDetails(emptyForm, EMPTY_PRESTEP, {
      name: '  Galaxy A15 ',
      details: ' Samsung, black ',
    })!;
    expect(saved.form.name).toBe('Galaxy A15');
    expect(saved.form.description).toBe('Samsung, black');
    expect(sellerAutofillHint(saved.seller)).toBe(
      'Galaxy A15 — Samsung, black'
    );

    const merged = mergeSuggestionForm(
      saved.form,
      { name: 'Phone', descriptionSuggestion: 'A smartphone.' } as never,
      false,
      false,
      saved.seller
    );
    expect(merged.name).toBe('Galaxy A15');

    const edited = saveSellerPhotoDetails(saved.form, saved.seller, {
      name: 'Galaxy A15',
      details: '',
    })!;
    expect(edited.form.description).toBe('');
    expect(sellerAutofillHint(edited.seller)).toBe('Galaxy A15');
    expect(sellerAutofillHint(EMPTY_PRESTEP)).toBeUndefined();
  });

  it('keeps an existing description and seller price when details change', () => {
    const saved = saveSellerPhotoDetails(
      { ...emptyForm, description: 'My own description', price: '1000' },
      { name: 'Old name', price: '1000', details: 'Old details' },
      { name: 'New name', details: 'New details' }
    )!;
    expect(saved.form.description).toBe('My own description');
    expect(saved.seller.price).toBe('1000');
  });
});
