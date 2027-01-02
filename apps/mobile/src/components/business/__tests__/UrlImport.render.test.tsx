import React from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderWithProviders } from '../../../__tests__/test-utils';
import { ThemeProvider } from '../../../contexts/ThemeContext';
import { AddItemMethodSheet } from '../AddItemMethodSheet';
import { UrlImportSelectStep } from '../url-import/UrlImportSelectStep';
import { UrlImportReviewStep } from '../url-import/UrlImportReviewStep';
import type {
  UrlImportCandidate,
  UrlImportCreateStatusData,
  UrlImportSession,
} from '../../../types/business/urlImport';
import type { BusinessLocation } from '../../../types/business/locations';

jest.mock('../../../components/common/BottomSheet', () => {
  const { View, Text } = require('react-native');
  return {
    BottomSheet: ({
      visible,
      title,
      children,
      footer,
    }: {
      visible: boolean;
      title?: string;
      children: React.ReactNode;
      footer?: React.ReactNode;
    }) =>
      visible ? (
        <View testID="mock-bottom-sheet">
          {title ? <Text>{title}</Text> : null}
          {children}
          {footer}
        </View>
      ) : null,
  };
});

jest.mock('../../../hooks/business/useSellerCommissionRate', () => ({
  useSellerCommissionRate: () => 7,
  useSellerPickupCommissionRate: () => null,
  parsePriceInput: (v: unknown) => {
    const n = Number(String(v ?? '').replace(',', '.'));
    return String(v ?? '').trim() !== '' && Number.isFinite(n) ? n : null;
  },
}));

jest.mock('../../../hooks/useProfileMe', () => ({
  useProfileMe: () => ({
    me: { business: { id: 'biz-1' } },
  }),
}));

jest.mock('react-native-safe-area-context', () => {
  const actual = jest.requireActual('react-native-safe-area-context');
  return {
    ...actual,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});

jest.mock('../../../hooks/useKeyboardVerticalOffset', () => ({
  ...jest.requireActual('../../../hooks/useKeyboardVerticalOffset'),
  useKeyboardVerticalOffset: () => 0,
}));

jest.mock('../../../services/urlImportApi', () => ({
  buildUrlImportPreviewUrl: (p: string | null | undefined) =>
    p ? `https://api.test.rendasua.com/api${p}` : null,
}));

jest.mock('../../../services/businessImageUpload', () => ({
  uploadBusinessImages: jest.fn(async () => ['img-new']),
}));

jest.mock('expo-image-picker', () => ({
  UIImagePickerPreferredAssetRepresentationMode: { Compatible: 'compatible' },
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchImageLibraryAsync: jest.fn(async () => ({ canceled: true, assets: [] })),
}));

jest.mock('../../../services/businessItemFormService', () => ({
  fetchItemFormCategories: jest.fn(async () => [
    { id: 1, name: 'Bags', item_sub_categories: [{ id: 11, name: 'Totes', item_category_id: 1 }] },
  ]),
}));

const mockUpdateItem = jest.fn(async (_id: unknown, _body: unknown) => ({ success: true }));
const mockQuickPublish = jest.fn(async (_id: unknown, _body: unknown) => ({
  success: true,
  data: { item: { id: 'item-1', moderation_status: 'pending' }, inventory: { id: 'inv-1' } },
}));

jest.mock('../../../services/businessApi', () => ({
  businessApi: {
    catalog: {
      updateItem: (id: unknown, body: unknown) => mockUpdateItem(id, body),
      quickPublish: (id: unknown, body: unknown) => mockQuickPublish(id, body),
    },
    images: {
      associateItem: jest.fn(async () => ({ success: true })),
      setAsMain: jest.fn(async () => ({ success: true })),
    },
  },
}));

function wrap(ui: React.ReactElement) {
  return renderWithProviders(<ThemeProvider>{ui}</ThemeProvider>);
}

const sampleLocations = [
  {
    id: 'loc-1',
    name: 'Boutique Akwa · Douala',
    commission_pricing_mode: 'added_to_price',
  },
] as BusinessLocation[];

const sampleCandidates: UrlImportCandidate[] = [
  {
    candidateId: 'c1',
    name: 'Leather tote bag',
    description: 'Everyday leather tote',
    brand: 'Maison Akwa',
    categoryName: 'Bags',
    subCategoryName: 'Totes',
    categoryHint: null,
    sku: 'SKU-1',
    productUrl: 'https://akwastyle.com/products/leather-tote',
    sourceImageUrl: 'https://akwastyle.com/tote.jpg',
    previewPath: '/business-items/url-import/sessions/s1/preview/c1',
    extractedPrice: 25000,
    extractedCurrency: 'XAF',
    businessCurrency: 'XAF',
    currencyMatch: true,
    prefillPrice: 25000,
    fingerprint: 'fp-1',
    duplicateStatus: 'none',
    existingItemId: null,
    existingItemName: null,
    duplicateReason: null,
    variantCount: 1,
    selectedByDefault: true,
  },
  {
    candidateId: 'c2',
    name: 'Imported sneakers',
    description: 'Classic white sneakers',
    brand: 'Kaya Studio',
    categoryName: 'Shoes',
    subCategoryName: 'Sneakers',
    categoryHint: null,
    sku: 'SKU-2',
    productUrl: 'https://akwastyle.com/products/sneakers',
    sourceImageUrl: 'https://akwastyle.com/sneakers.jpg',
    previewPath: '/business-items/url-import/sessions/s1/preview/c2',
    extractedPrice: 45,
    extractedCurrency: 'USD',
    businessCurrency: 'XAF',
    currencyMatch: false,
    prefillPrice: null,
    fingerprint: 'fp-2',
    duplicateStatus: 'similar',
    existingItemId: 'existing-2',
    existingItemName: 'White sneakers',
    duplicateReason: 'similar_name',
    variantCount: 2,
    selectedByDefault: true,
  },
  {
    candidateId: 'c3',
    name: 'Natural shea butter',
    description: 'Unscented 250 ml jar',
    brand: 'Ndoa Naturals',
    categoryName: 'Beauty',
    subCategoryName: 'Skincare',
    categoryHint: null,
    sku: 'SKU-3',
    productUrl: 'https://akwastyle.com/products/shea',
    sourceImageUrl: 'https://akwastyle.com/shea.jpg',
    previewPath: '/business-items/url-import/sessions/s1/preview/c3',
    extractedPrice: 5000,
    extractedCurrency: 'XAF',
    businessCurrency: 'XAF',
    currencyMatch: true,
    prefillPrice: 5000,
    fingerprint: 'fp-3',
    duplicateStatus: 'exact',
    existingItemId: 'existing-3',
    existingItemName: 'Natural shea butter',
    duplicateReason: 'provenance',
    variantCount: 1,
    selectedByDefault: false,
  },
];

const sampleSession: UrlImportSession = {
  sessionId: 's1',
  businessId: 'biz-1',
  userId: 'u1',
  sourceUrl: 'https://akwastyle.com/new-arrivals',
  finalUrl: 'https://akwastyle.com/new-arrivals',
  businessCurrency: 'XAF',
  status: 'ready',
  progress: 100,
  stage: 'ready',
  errorCode: null,
  errorMessage: null,
  maxProducts: 40,
  totalFoundBeforeCap: 25,
  removedIntraPageDuplicates: 2,
  truncatedByCap: true,
  aiCleanupAvailable: false,
  candidates: sampleCandidates,
  createStatus: 'idle',
  createProgress: 0,
  createTotalSelected: 0,
  createCompletedCount: 0,
  createResults: [],
};

describe('AddItemMethodSheet (Mockup 1 Entry Chooser)', () => {
  it('renders both Add from photos and Import from URL and invokes callbacks', async () => {
    const onDismiss = jest.fn();
    const onSelectPhotos = jest.fn();
    const onSelectUrl = jest.fn();

    await wrap(
      <AddItemMethodSheet
        visible
        onDismiss={onDismiss}
        onSelectPhotos={onSelectPhotos}
        onSelectUrl={onSelectUrl}
      />
    );

    expect(screen.getByText('Add from photos')).toBeTruthy();
    expect(screen.getByText('Import from URL')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('add-item-method-url'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onSelectUrl).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByTestId('add-item-method-photos'));
    expect(onSelectPhotos).toHaveBeenCalledTimes(1);
  });
});

describe('UrlImportSelectStep (Step 2)', () => {
  it('disables exact duplicates, warns similar matches, shows currency mismatch, cap notice, buyer price preview, and AI cleanup note', async () => {
    const onToggle = jest.fn();
    await wrap(
      <UrlImportSelectStep
        session={sampleSession}
        selectedIds={['c1', 'c2']}
        pricingMode="added_to_price"
        authHeaders={{ Authorization: 'Bearer tok' }}
        submitting={false}
        onToggleCandidate={onToggle}
        onToggleSelectAll={jest.fn()}
        onChangeLink={jest.fn()}
        onContinue={jest.fn()}
      />
    );

    expect(screen.getByTestId('url-import-cap-notice')).toBeTruthy();
    expect(screen.getByTestId('url-import-exact-badge-c3')).toBeTruthy();
    expect(screen.getByTestId('url-import-similar-badge-c2')).toBeTruthy();
    expect(screen.getByTestId('url-import-currency-mismatch-c2')).toBeTruthy();
    expect(screen.getByTestId('url-import-buyer-price-c1')).toBeTruthy();
    expect(screen.getByTestId('url-import-no-ai-cleanup-note')).toBeTruthy();
    expect(screen.queryByText(/service fee/i)).toBeNull();

    // Pressing exact duplicate does not toggle
    await fireEvent.press(screen.getByTestId('url-import-candidate-c3'));
    expect(onToggle).not.toHaveBeenCalled();
  });

  it('shows merchant payout preview under included_in_price mode without service fee', async () => {
    await wrap(
      <UrlImportSelectStep
        session={sampleSession}
        selectedIds={['c1']}
        pricingMode="included_in_price"
        authHeaders={{ Authorization: 'Bearer tok' }}
        submitting={false}
        onToggleCandidate={jest.fn()}
        onToggleSelectAll={jest.fn()}
        onChangeLink={jest.fn()}
        onContinue={jest.fn()}
      />
    );

    expect(screen.getByTestId('url-import-payout-c1')).toBeTruthy();
    expect(screen.queryByText(/service fee/i)).toBeNull();
  });
});

describe('UrlImportReviewStep (Step 3)', () => {
  beforeEach(() => {
    mockUpdateItem.mockClear();
    mockQuickPublish.mockClear();
  });

  it('shows creating progress while createStatus is creating', async () => {
    const creatingData: UrlImportCreateStatusData = {
      sessionId: 's1',
      createStatus: 'creating',
      createProgress: 40,
      createTotalSelected: 2,
      createCompletedCount: 1,
      createResults: [],
      aiCleanupAvailable: false,
    };

    await wrap(
      <UrlImportReviewStep
        sourceUrl="https://akwastyle.com/new-arrivals"
        businessCurrency="XAF"
        candidates={sampleCandidates}
        selectedLocationId="loc-1"
        locations={sampleLocations}
        createStatusData={creatingData}
        authHeaders={{ Authorization: 'Bearer tok' }}
        onImportAnother={jest.fn()}
        onViewItems={jest.fn()}
        onNotify={jest.fn()}
      />
    );

    expect(screen.getByTestId('url-import-creating-card')).toBeTruthy();
  });

  it('pipes created drafts into review/publish without AI cleanup controls', async () => {
    const doneData: UrlImportCreateStatusData = {
      sessionId: 's1',
      createStatus: 'completed',
      createProgress: 100,
      createTotalSelected: 1,
      createCompletedCount: 1,
      createResults: [
        {
          candidateId: 'c1',
          status: 'created',
          itemId: 'item-1',
          imageId: 'img-1',
          name: 'Leather tote bag',
        },
      ],
      aiCleanupAvailable: false,
    };

    await wrap(
      <UrlImportReviewStep
        sourceUrl="https://akwastyle.com/new-arrivals"
        businessCurrency="XAF"
        candidates={sampleCandidates}
        selectedLocationId="loc-1"
        locations={sampleLocations}
        createStatusData={doneData}
        authHeaders={{ Authorization: 'Bearer tok' }}
        onImportAnother={jest.fn()}
        onViewItems={jest.fn()}
        onNotify={jest.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByTestId('url-import-review-photo-card')).toBeTruthy();
    });
    expect(screen.getByTestId('url-import-review-no-ai-cleanup')).toBeTruthy();
    expect(screen.queryByTestId('item-photo-ai')).toBeNull();

    await fireEvent.press(screen.getByTestId('url-import-publish-cta'));
    await waitFor(() => {
      expect(mockUpdateItem).toHaveBeenCalledTimes(1);
      expect(mockQuickPublish).toHaveBeenCalledWith('item-1', {
        locationId: 'loc-1',
        quantity: 1,
        sellingPrice: 25000,
      });
    });
  });

  it('shows saved autofill details and saves merchant edits as drafts', async () => {
    await wrap(
      <UrlImportReviewStep
        sourceUrl="https://akwastyle.com/new-arrivals"
        businessCurrency="XAF"
        candidates={[sampleCandidates[0]]}
        selectedLocationId="loc-1"
        locations={sampleLocations}
        createStatusData={{
          sessionId: 's1',
          createStatus: 'completed',
          createProgress: 100,
          createTotalSelected: 1,
          createCompletedCount: 1,
          createResults: [
            {
              candidateId: 'c1',
              status: 'created',
              itemId: 'item-1',
              name: 'Leather tote bag',
              details: {
                description: 'A durable leather tote for everyday use.',
                brand: 'Maison Akwa',
                categoryName: 'Bags',
                subCategoryName: 'Totes',
                weight: 1.5,
                weightUnit: 'kg',
                dimensions: '30 × 20 × 10 cm',
                color: 'Brown',
                model: 'T1',
                isUsed: false,
              },
            },
          ],
          aiCleanupAvailable: false,
        }}
        authHeaders={null}
        enrichmentFallback
        onImportAnother={jest.fn()}
        onViewItems={jest.fn()}
        onNotify={jest.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByTestId('url-import-review-weight').props.value).toBe('1.5');
    });
    expect(screen.getByTestId('url-import-review-dimensions').props.value).toBe(
      '30 × 20 × 10 cm'
    );
    expect(screen.getByTestId('url-import-review-color').props.value).toBe('Brown');
    expect(screen.getByTestId('url-import-review-description').props.value).toBe(
      'A durable leather tote for everyday use.'
    );
    expect(screen.getByTestId('url-import-enrichment-fallback')).toBeTruthy();

    await fireEvent.changeText(
      screen.getByTestId('url-import-review-dimensions'),
      '40 × 20 × 10 cm'
    );
    await fireEvent.changeText(screen.getByTestId('url-import-review-brand'), '');
    await fireEvent.press(screen.getByTestId('url-import-save-drafts'));

    await waitFor(() => {
      expect(mockUpdateItem).toHaveBeenCalledWith(
        'item-1',
        expect.objectContaining({
          dimensions: '40 × 20 × 10 cm',
          brand_id: null,
        })
      );
    });
    expect(mockUpdateItem.mock.calls[0][1]).not.toHaveProperty('weight');
  });
});
