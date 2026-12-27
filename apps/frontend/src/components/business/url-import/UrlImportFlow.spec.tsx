import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import type {
  UrlImportCandidate,
  UrlImportCreateStatusData,
  UrlImportSession,
} from '../../../utils/urlImport';
import UrlImportCreateReviewStep from './UrlImportCreateReviewStep';
import UrlImportSelectStep from './UrlImportSelectStep';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, defaultOrOpts?: string | Record<string, unknown>, opts?: Record<string, unknown>) => {
      const template = typeof defaultOrOpts === 'string' ? defaultOrOpts : key;
      const vars = typeof defaultOrOpts === 'object' ? defaultOrOpts : opts;
      if (!vars) return template;
      return template.replace(/\{\{(\w+)\}\}/g, (_, k) => String(vars[k] ?? ''));
    },
    i18n: { language: 'en' },
  }),
}));

const mockEnqueueSnackbar = jest.fn();
jest.mock('notistack', () => ({
  useSnackbar: () => ({ enqueueSnackbar: mockEnqueueSnackbar }),
}));

const mockGraphQLClient = { request: jest.fn() };
jest.mock('../../../hooks/useGraphQLClient', () => ({
  useGraphQLClient: () => ({ client: mockGraphQLClient, isLoading: false }),
}));

const mockUpdateItem = jest.fn();
const mockQuickPublishItem = jest.fn();
jest.mock('../../../hooks/useItems', () => ({
  useItems: () => ({
    updateItem: mockUpdateItem,
    quickPublishItem: mockQuickPublishItem,
  }),
}));

jest.mock('../../../hooks/useSellerCommissionRate', () => ({
  useSellerCommissionRate: () => 7,
  parsePriceInput: (v: string | number | null | undefined) => {
    const n = typeof v === 'number' ? v : Number.parseFloat(String(v ?? ''));
    return Number.isFinite(n) && n > 0 ? n : null;
  },
}));

jest.mock('./CandidateThumbnail', () => ({
  __esModule: true,
  default: ({ alt }: { alt: string }) => <div data-testid="mock-thumb">{alt}</div>,
}));

const candidates: UrlImportCandidate[] = [
  {
    candidateId: 'c1',
    name: 'Leather tote bag',
    description: 'Everyday leather tote',
    brand: 'Maison Akwa',
    categoryName: 'Fashion',
    subCategoryName: 'Bags',
    categoryHint: 'Bags',
    sku: 'SKU-1',
    productUrl: 'https://akwastyle.com/products/tote',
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
    name: 'Ankara wrap dress',
    description: 'Cotton wrap dress',
    brand: 'Kaya Studio',
    categoryName: 'Fashion',
    subCategoryName: 'Dresses',
    categoryHint: 'Dresses',
    sku: null,
    productUrl: 'https://akwastyle.com/products/dress',
    sourceImageUrl: 'https://akwastyle.com/dress.jpg',
    previewPath: '/business-items/url-import/sessions/s1/preview/c2',
    extractedPrice: 40,
    extractedCurrency: 'USD',
    businessCurrency: 'XAF',
    currencyMatch: false,
    prefillPrice: null,
    fingerprint: 'fp-2',
    duplicateStatus: 'similar',
    existingItemId: 'existing-2',
    existingItemName: 'Ankara dress',
    duplicateReason: 'similar_name',
    variantCount: 3,
    selectedByDefault: true,
  },
  {
    candidateId: 'c3',
    name: 'Natural shea butter',
    description: 'Unscented 250ml jar',
    brand: 'Ndoa Naturals',
    categoryName: 'Beauty',
    subCategoryName: 'Skincare',
    categoryHint: 'Skincare',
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

const mockSession: UrlImportSession = {
  sessionId: 's1',
  businessId: 'b1',
  userId: 'u1',
  sourceUrl: 'https://akwastyle.com/new-arrivals',
  finalUrl: 'https://akwastyle.com/new-arrivals',
  businessCurrency: 'XAF',
  status: 'ready',
  progress: 100,
  stage: 'ready',
  errorCode: null,
  errorMessage: null,
  maxProducts: 20,
  totalFoundBeforeCap: 25,
  removedIntraPageDuplicates: 2,
  truncatedByCap: true,
  aiCleanupAvailable: false,
  candidates,
  createStatus: 'idle',
  createProgress: 0,
  createTotalSelected: 0,
  createCompletedCount: 0,
  createResults: [],
  createdAt: '2026-12-26T20:00:00Z',
  updatedAt: '2026-12-26T20:00:00Z',
};

describe('UrlImportSelectStep', () => {
  it('renders count badge, duplicate disabled state, currency mismatch input, cap/dupe notices, and no-AI-cleanup note', () => {
    const onToggleCandidate = jest.fn();
    const onToggleSelectAll = jest.fn();
    const onPriceOverrideChange = jest.fn();

    render(
      <UrlImportSelectStep
        session={mockSession}
        locationName="Boutique Akwa · Douala"
        pricingMode="added_to_price"
        commissionPercent={7}
        selectedIds={['c1', 'c2']}
        priceOverrides={{}}
        onToggleCandidate={onToggleCandidate}
        onToggleSelectAll={onToggleSelectAll}
        onPriceOverrideChange={onPriceOverrideChange}
        onBackToLink={jest.fn()}
        onCancel={jest.fn()}
        onContinue={jest.fn()}
        submitting={false}
      />
    );

    // 3 of 20 max badge & notices
    expect(screen.getByTestId('url-import-count-badge').textContent).toContain('3 of 20 max');
    expect(screen.getByTestId('url-import-cap-notice')).toBeTruthy();
    expect(screen.getByTestId('url-import-removed-dupes-note').textContent).toContain(
      '2 repeated entries on this page were removed.'
    );
    expect(screen.getByTestId('url-import-no-ai-cleanup-note').textContent).toContain(
      'AI cleanup isn’t available for URL imports'
    );

    // Exact duplicate is unchecked and disabled with badge
    const dupCheckbox = screen.getByTestId('url-import-checkbox-c3') as HTMLInputElement;
    expect(dupCheckbox.checked).toBe(false);
    expect(dupCheckbox.disabled).toBe(true);
    expect(screen.getByTestId('duplicate-exact-badge-c3').textContent).toContain(
      'Already in your catalog'
    );

    // Similar match has warning badge and is selectable
    const simCheckbox = screen.getByTestId('url-import-checkbox-c2') as HTMLInputElement;
    expect(simCheckbox.checked).toBe(true);
    expect(simCheckbox.disabled).toBe(false);
    expect(screen.getByTestId('duplicate-similar-badge-c2')).toBeTruthy();

    // Currency mismatch shows reference and local price input
    expect(screen.getByTestId('candidate-currency-mismatch-c2')).toBeTruthy();
    const localPriceInput = screen.getByTestId('candidate-price-input-c2');
    fireEvent.change(localPriceInput, { target: { value: '18000' } });
    expect(onPriceOverrideChange).toHaveBeenCalledWith('c2', '18000');

    // Continue button reflects selected count
    expect(screen.getByTestId('url-import-continue-btn').textContent).toContain(
      'Continue with 2 selected'
    );
  });

  it('adapts column labels to included_in_price mode without mentioning service fee', () => {
    const { container } = render(
      <UrlImportSelectStep
        session={mockSession}
        pricingMode="included_in_price"
        commissionPercent={7}
        selectedIds={['c1']}
        priceOverrides={{}}
        onToggleCandidate={jest.fn()}
        onToggleSelectAll={jest.fn()}
        onPriceOverrideChange={jest.fn()}
        onBackToLink={jest.fn()}
        onCancel={jest.fn()}
        onContinue={jest.fn()}
        submitting={false}
      />
    );

    expect(container.textContent).toContain('Price buyers see');
    expect(container.textContent).toContain('You receive');
    expect(container.textContent?.toLowerCase()).not.toContain('service fee');
  });
});

describe('UrlImportCreateReviewStep', () => {
  const locations = [
    {
      id: 'loc-1',
      business_id: 'b1',
      name: 'Boutique Akwa',
      location_type: 'store',
      is_active: true,
      is_primary: true,
      commission_pricing_mode: 'added_to_price' as const,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
      address: {
        id: 'addr-1',
        address_line_1: 'Akwa',
        city: 'Douala',
        state: 'Littoral',
        postal_code: '',
        country: 'CM',
      },
    },
  ];

  beforeEach(() => {
    jest.clearAllMocks();
    mockUpdateItem.mockResolvedValue({});
    mockQuickPublishItem.mockResolvedValue({ item: { id: 'item-1', moderation_status: 'pending' } });
  });

  it('shows live preparation progress while backend creates drafts', () => {
    const creatingStatus: UrlImportCreateStatusData = {
      sessionId: 's1',
      createStatus: 'creating',
      createProgress: 50,
      createTotalSelected: 2,
      createCompletedCount: 1,
      createResults: [
        { candidateId: 'c1', status: 'created', itemId: 'item-1', name: 'Leather tote bag' },
      ],
      aiCleanupAvailable: false,
    };

    render(
      <UrlImportCreateReviewStep
        session={mockSession}
        selectedCandidates={[candidates[0], candidates[1]]}
        priceOverrides={{}}
        createStatus={creatingStatus}
        locations={locations}
        initialLocationId="loc-1"
        onImportAnother={jest.fn()}
        onViewMyItems={jest.fn()}
      />
    );

    expect(screen.getByTestId('url-import-preparing-card')).toBeTruthy();
    expect(screen.getByText('1 of 2 ready')).toBeTruthy();
    expect(screen.getByText('Draft ready')).toBeTruthy();
    expect(screen.getByText('Saving photo…')).toBeTruthy();
  });

  it('pipes created draft into review & publish with AI cleanup hidden and shows confirmation after publishing', async () => {
    const completedStatus: UrlImportCreateStatusData = {
      sessionId: 's1',
      createStatus: 'completed',
      createProgress: 100,
      createTotalSelected: 1,
      createCompletedCount: 1,
      createResults: [
        { candidateId: 'c1', status: 'created', itemId: 'item-1', name: 'Leather tote bag' },
      ],
      aiCleanupAvailable: false,
    };

    render(
      <UrlImportCreateReviewStep
        session={mockSession}
        selectedCandidates={[candidates[0]]}
        priceOverrides={{}}
        createStatus={completedStatus}
        locations={locations}
        initialLocationId="loc-1"
        onImportAnother={jest.fn()}
        onViewMyItems={jest.fn()}
      />
    );

    expect(screen.getByTestId('url-import-review-step')).toBeTruthy();
    expect(screen.getByTestId('url-import-review-no-ai-cleanup').textContent).toContain(
      'AI cleanup isn’t available for URL imports'
    );
    expect(screen.queryByTestId('item-photo-ai')).toBeNull();

    fireEvent.click(screen.getByTestId('url-import-publish-btn'));

    await waitFor(() => {
      expect(mockUpdateItem).toHaveBeenCalledWith('item-1', {
        name: 'Leather tote bag',
        description: 'Everyday leather tote',
        price: 25000,
      });
      expect(mockQuickPublishItem).toHaveBeenCalledWith('item-1', {
        locationId: 'loc-1',
        quantity: 1,
        sellingPrice: 25000,
      });
      expect(screen.getByTestId('url-import-confirmation-card')).toBeTruthy();
    });
  });

  it('shows saved autofill details and publishes only the merchant changes', async () => {
    const mockRequest = jest.fn().mockResolvedValue({
      item_categories: [
        {
          id: 1,
          name: 'Fashion',
          item_sub_categories: [
            { id: 11, name: 'Bags' },
            { id: 12, name: 'Shoes' },
          ],
        },
      ],
    });
    mockGraphQLClient.request = mockRequest;

    render(
      <UrlImportCreateReviewStep
        session={mockSession}
        selectedCandidates={[candidates[0]]}
        priceOverrides={{}}
        createStatus={{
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
                categoryName: 'Fashion',
                subCategoryName: 'Bags',
                weight: 1.5,
                weightUnit: 'kg',
                dimensions: '30 × 20 × 10 cm',
                color: 'Brown',
                model: 'T1',
                isUsed: false,
                isFragile: true,
              },
            },
          ],
          aiCleanupAvailable: false,
        }}
        locations={locations}
        initialLocationId="loc-1"
        onImportAnother={jest.fn()}
        onViewMyItems={jest.fn()}
      />
    );

    const value = (id: string) =>
      (screen.getByTestId(id) as HTMLInputElement).value;
    expect(value('url-import-review-description')).toBe(
      'A durable leather tote for everyday use.'
    );
    expect(value('url-import-review-weight')).toBe('1.5');
    expect(value('url-import-review-dimensions')).toBe('30 × 20 × 10 cm');
    expect(value('url-import-review-color')).toBe('Brown');
    expect(value('url-import-review-brand')).toBe('Maison Akwa');
    expect(
      screen.getByTestId('url-import-review-category-display').textContent
    ).toBe('Fashion › Bags');
    expect(mockRequest).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId('url-import-review-weight'), {
      target: { value: '-2' },
    });
    fireEvent.click(screen.getByTestId('url-import-publish-btn'));
    expect(mockUpdateItem).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId('url-import-review-weight'), {
      target: { value: '2' },
    });
    fireEvent.change(screen.getByTestId('url-import-review-dimensions'), {
      target: { value: '40 × 20 × 10 cm' },
    });
    fireEvent.change(screen.getByTestId('url-import-review-brand'), {
      target: { value: '' },
    });

    fireEvent.click(screen.getByTestId('url-import-change-category'));
    await waitFor(() => expect(mockRequest).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(
        (screen.getByTestId('url-import-review-subcategory') as HTMLInputElement)
          .disabled
      ).toBe(false)
    );
    fireEvent.change(screen.getByTestId('url-import-review-subcategory'), {
      target: { value: 'Shoes' },
    });

    fireEvent.click(screen.getByTestId('url-import-publish-btn'));
    await waitFor(() =>
      expect(mockUpdateItem).toHaveBeenCalledWith('item-1', {
        name: 'Leather tote bag',
        description: 'A durable leather tote for everyday use.',
        price: 25000,
        categoryName: 'Fashion',
        subCategoryName: 'Shoes',
        brand_id: null,
        weight: 2,
        weight_unit: 'kg',
        dimensions: '40 × 20 × 10 cm',
      })
    );
  });
});
