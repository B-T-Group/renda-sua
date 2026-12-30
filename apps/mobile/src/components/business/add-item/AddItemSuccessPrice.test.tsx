import Module from 'node:module';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CreatedSaleItemSummary } from '../../../types/business/items';

const m = vi.hoisted(() => ({
  accountType: vi.fn(),
  language: 'en' as 'en' | 'fr',
}));

vi.mock('../../../services/businessApi', () => ({
  businessApi: { accountType: { get: m.accountType } },
}));
vi.mock('@/services/businessApi', () => ({
  businessApi: { accountType: { get: m.accountType } },
}));
vi.mock('react-native', () => ({
  Platform: { OS: 'ios', select: (o: Record<string, unknown>) => o.ios ?? o.default },
  StyleSheet: { create: (s: unknown) => s },
  Image: 'Image',
  ScrollView: 'ScrollView',
  View: 'View',
}));
vi.mock('react-native-paper', () => ({ Text: 'Text', Button: () => null }));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ bottom: 0, top: 0, left: 0, right: 0 }),
}));
vi.mock('@expo/vector-icons/MaterialCommunityIcons', () => ({
  default: () => null,
}));
vi.mock('lottie-react-native', () => ({ default: () => null }));
vi.mock('../../../theme/fonts', () => ({ fontFamily: {} }));
vi.mock('../../../utils/draftSuggestions', () => ({
  isPublishApproved: (s: string) => s === 'approved',
}));
vi.mock('../add-item/ProductEnrichmentNudge', () => ({
  ProductEnrichmentNudge: () => null,
}));
vi.mock('react-i18next', async () => {
  const english = (await import('../../../i18n/locales/en.json')).default;
  const french = (await import('../../../i18n/locales/fr.json')).default;
  return {
    useTranslation: () => ({
      t: (key: string, fallback?: string) => {
        const dict: unknown = m.language === 'fr' ? french : english;
        const value = key
          .split('.')
          .reduce<unknown>(
            (o, part) =>
              o && typeof o === 'object'
                ? (o as Record<string, unknown>)[part]
                : undefined,
            dict
          );
        return typeof value === 'string' ? value : fallback ?? key;
      },
      i18n: { language: m.language },
    }),
  };
});
vi.mock('../../../contexts/ThemeContext', () => ({
  useTheme: () => ({
    colors: {
      primary: { main: '#063', dark: '#042' },
      accent: { main: '#fb0', ink: '#000' },
      text: { primary: '#000', secondary: '#555' },
    },
    spacing: { sm: 8, md: 12, lg: 16 },
    shadows: {},
    swiftRadius: {},
  }),
}));

import i18n from 'i18next';
import { AddItemSuccessStep } from './AddItemSuccessStep';
import {
  resetCommissionPercentCache,
  useCommissionPercent,
} from '../../../hooks/business/useCommissionPercent';
import {
  donePricingMode,
  resolveDonePrice,
  serverBuyerPriceFromResponse,
} from '../../../utils/addItemDonePrice';

type Node = {
  type: unknown;
  props: Record<string, unknown>;
  children: Array<Node | string> | null;
  findAll: (fn: (n: Node) => boolean) => Node[];
};
type Renderer = {
  root: Node;
  unmount: () => void;
  update: (el: React.ReactElement) => void;
};
const tr = Module.createRequire(import.meta.url)('react-test-renderer') as {
  create: (el: React.ReactElement) => Renderer;
  act: (cb: () => void | Promise<void>) => Promise<void>;
};
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const locations = [
  {
    id: 'added',
    is_primary: true,
    commission_pricing_mode: 'added_to_price' as const,
  },
  {
    id: 'included',
    is_primary: false,
    commission_pricing_mode: 'included_in_price' as const,
  },
];

function itemFor(
  locationId: string,
  extra: Partial<CreatedSaleItemSummary> = {}
) {
  return {
    id: 'item-1',
    name: 'Black Bottle',
    price: 10000,
    currency: 'XAF',
    pricingMode: donePricingMode(locations, locationId),
    ...extra,
  } satisfies CreatedSaleItemSummary;
}

let renderer: Renderer | null = null;
const noop = () => {};

function done(item: CreatedSaleItemSummary, commissionRate?: number | null) {
  return (
    <AddItemSuccessStep
      item={item}
      commissionRate={commissionRate}
      onBackToItems={noop}
      onBackToDashboard={noop}
      onViewItem={noop}
    />
  );
}

async function mount(el: React.ReactElement) {
  await tr.act(async () => {
    renderer = tr.create(el);
  });
}

async function update(el: React.ReactElement) {
  await tr.act(async () => {
    renderer!.update(el);
  });
}

function textOf(n: Node): string {
  return (n.children ?? [])
    .map((c) => (typeof c === 'string' ? c : textOf(c)))
    .join('');
}

function cardText(): string {
  const card = renderer!.root.findAll(
    (n) => n.type === 'View' && n.props.testID === 'add-item-store-card'
  )[0];
  return card
    .findAll((n) => n.type === 'Text')
    .map(textOf)
    .join(' | ')
    .replace(/\u00a0/g, ' ');
}

const quietRates = { success: true, data: { commissionPercentage: 7 } };

beforeEach(async () => {
  resetCommissionPercentCache();
  if (!i18n.isInitialized) await i18n.init({ lng: 'en', resources: {} });
  m.accountType.mockReset();
  m.language = 'en';
  await i18n.changeLanguage('en');
});

afterEach(async () => {
  if (renderer) {
    const r = renderer;
    renderer = null;
    await tr.act(async () => r.unmount());
  }
});

describe('Done screen item price', () => {
  it('adds the commission when the location adds it to the price', async () => {
    await mount(done(itemFor('added'), 7));
    expect(cardText()).toContain('Price shown to buyers | 10,700 FCFA');
    expect(cardText()).not.toContain('10,000');
  });

  it('keeps the entered price when the location includes the commission', async () => {
    await mount(done(itemFor('included'), 7));
    expect(cardText()).toContain('Price shown to buyers | 10,000 FCFA');
    expect(cardText()).not.toContain('10,700');
  });

  it.each(['added', 'included'])(
    'labels the entered price honestly when no rate is available (%s)',
    async (locationId) => {
      await mount(done(itemFor(locationId), null));
      expect(cardText()).toContain('Price you entered | 10,000 FCFA');
      expect(cardText()).not.toContain('Price shown to buyers');
      expect(m.accountType).not.toHaveBeenCalled();
    }
  );

  it('shows the French fallback label on a saved draft', async () => {
    m.language = 'fr';
    await i18n.changeLanguage('fr');
    await mount(
      <AddItemSuccessStep
        item={itemFor('added')}
        commissionRate={null}
        savedAsDraft
        onBackToItems={noop}
        onBackToDashboard={noop}
        onViewItem={noop}
      />
    );
    expect(cardText()).toContain('Prix que vous avez saisi | 10 000 FCFA');
    expect(cardText()).not.toContain('Prix affiché au client');
  });

  it('prefers the buyer price computed by the server', async () => {
    const response = {
      success: true,
      data: { item: { id: 'item-1', buyer_price: '11200' } },
    };
    const item = itemFor('added', {
      buyerPrice: serverBuyerPriceFromResponse(response, 'added'),
    });
    await mount(done(item, 7));
    expect(cardText()).toContain('Price shown to buyers | 11,200 FCFA');
    await update(done(item, null));
    expect(cardText()).toContain('Price shown to buyers | 11,200 FCFA');
  });

  it('treats a 0% commission as a known rate', async () => {
    await mount(done(itemFor('added'), 0));
    expect(cardText()).toContain('Price shown to buyers | 10,000 FCFA');
  });

  it('shows no price for a draft saved without one', () => {
    expect(resolveDonePrice({ id: 'item-1', name: 'Draft' }, 7)).toBeNull();
  });
});

describe('server buyer price in existing responses', () => {
  it('ignores merchant prices and invalid values', () => {
    expect(
      serverBuyerPriceFromResponse(
        {
          success: true,
          data: {
            item: { id: 'item-1', moderation_status: 'approved' },
            inventory: { id: 'inv' },
          },
        },
        'added'
      )
    ).toBeUndefined();
    expect(
      serverBuyerPriceFromResponse(
        { success: true, data: { item: { price: 10000 } } },
        'added'
      )
    ).toBeUndefined();
    expect(
      serverBuyerPriceFromResponse(
        {
          success: true,
          data: { item: { buyer_price: null, client_price: '' } },
        },
        'added'
      )
    ).toBeUndefined();
    expect(serverBuyerPriceFromResponse(undefined)).toBeUndefined();
  });

  it('uses the inventory of the selected location only', () => {
    const response = {
      success: true,
      data: {
        item: {
          business_inventories: [
            { business_location_id: 'added', client_price: 10700 },
            { business_location_id: 'included', client_price: 10000 },
          ],
        },
      },
    };
    expect(serverBuyerPriceFromResponse(response, 'included')).toBe(10000);
    expect(serverBuyerPriceFromResponse(response, 'added')).toBe(10700);
    expect(serverBuyerPriceFromResponse(response, 'other')).toBeUndefined();
  });
});

describe('shared commission rate', () => {
  it('updates the Done card when step 2 loads a rate after the wizard request failed', async () => {
    m.accountType
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(quietRates);

    function Wizard({ step }: { step: 'waiting' | 'step2' }) {
      const rate = useCommissionPercent();
      return (
        <>
          {step === 'step2' ? <StepTwo /> : null}
          {done(itemFor('added'), rate)}
        </>
      );
    }
    function StepTwo() {
      useCommissionPercent();
      return null;
    }

    await mount(<Wizard step="waiting" />);
    expect(cardText()).toContain('Price you entered | 10,000 FCFA');
    expect(m.accountType).toHaveBeenCalledTimes(1);

    await update(<Wizard step="step2" />);
    expect(cardText()).toContain('Price shown to buyers | 10,700 FCFA');
    expect(m.accountType).toHaveBeenCalledTimes(2);
  });

  it('reuses the cached rate without another request', async () => {
    m.accountType.mockResolvedValue(quietRates);
    function Cached() {
      const rate = useCommissionPercent();
      return done(itemFor('included'), rate);
    }
    await mount(<Cached />);
    await mountSecondCached();
    async function mountSecondCached() {
      await tr.act(async () => renderer!.unmount());
      await mount(<Cached />);
    }
    expect(cardText()).toContain('Price shown to buyers | 10,000 FCFA');
    expect(m.accountType).toHaveBeenCalledTimes(1);
  });
});
