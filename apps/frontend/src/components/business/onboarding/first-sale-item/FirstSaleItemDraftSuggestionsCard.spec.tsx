import { ThemeProvider } from '@mui/material/styles';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import i18n from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import en from '../../../../../public/locales/en.json';
import fr from '../../../../../public/locales/fr.json';
import type { UseDraftSuggestionsResult } from '../../../../hooks/useDraftSuggestions';
import { theme } from '../../../../theme/theme';
import {
  deriveDraftSuggestionItems,
  type DraftSuggestionsView,
} from '../../../../utils/draftSuggestions';
import FirstSaleItemDraftSuggestionsCard from './FirstSaleItemDraftSuggestionsCard';
import FirstSaleItemSuccessStep from './FirstSaleItemSuccessStep';

jest.mock('../../../../contexts/UserProfileContext', () => ({
  useUserProfileContext: () => ({ profile: { business: { id: 'biz-1' } } }),
}));

jest.mock('./ProductEnrichmentNudge', () => () => null);

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    lng: 'en',
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
    resources: { en: { translation: en }, fr: { translation: fr } },
  });
}

function makeDraftSuggestions(
  view: DraftSuggestionsView | null,
  overrides: Partial<UseDraftSuggestionsResult> = {}
): UseDraftSuggestionsResult {
  return {
    view,
    derived: deriveDraftSuggestionItems(view),
    loading: false,
    busyKey: null,
    error: null,
    applyField: jest.fn(async () => undefined),
    dismissSuggestion: jest.fn(async () => undefined),
    startCleanup: jest.fn(async () => undefined),
    acceptCleanedPhoto: jest.fn(async () => undefined),
    rejectCleanedPhoto: jest.fn(async () => undefined),
    refresh: jest.fn(async () => undefined),
    ...overrides,
  };
}

function renderUi(ui: React.ReactElement) {
  return render(
    <MemoryRouter>
      <ThemeProvider theme={theme}>
        <I18nextProvider i18n={i18n}>{ui}</I18nextProvider>
      </ThemeProvider>
    </MemoryRouter>
  );
}

describe('FirstSaleItemDraftSuggestionsCard', () => {
  afterEach(async () => {
    cleanup();
    await i18n.changeLanguage('en');
  });

  it('renders nothing when there are no pending suggestions or cleanup states', () => {
    renderUi(
      <FirstSaleItemDraftSuggestionsCard
        draftSuggestions={makeDraftSuggestions(null)}
      />
    );
    expect(screen.queryByTestId('draft-suggestions-card')).toBeNull();
  });

  it('wires apply, dismiss, optional cleanup, replace_required, and ready cleaned photo actions', () => {
    const view: DraftSuggestionsView = {
      itemId: 'item-1',
      attestationId: 'att-1',
      verdict: 'propose',
      reason: null,
      issues: [],
      suggestions: {
        proposedTitle: 'Wireless Headphones',
        proposedDescription: 'Over-ear wireless headphones with charging cable.',
        imageActions: [
          { imageId: 'img-1', action: 'cleanup', note: 'Clean background' },
          { imageId: 'img-2', action: 'replace_required', note: 'Image too dark' },
        ],
      },
      suggestionDecisions: {},
      confidence: null,
      expiresAt: null,
      readyCleanedPhotos: [
        {
          jobId: 'job-1',
          resultId: 'res-1',
          itemImageId: 'img-ready',
          originalImageUrl: 'https://img/orig.jpg',
          cleanedImageUrl: 'https://img/clean.jpg',
          confidenceTier: 'high',
          status: 'completed',
        },
      ],
      openCleanupJobStatus: null,
    };
    const ds = makeDraftSuggestions(view);
    renderUi(<FirstSaleItemDraftSuggestionsCard draftSuggestions={ds} />);

    expect(screen.getByText('Suggestions before you publish')).toBeTruthy();
    expect(screen.getByText('Wireless Headphones')).toBeTruthy();
    expect(screen.getByText('Image too dark')).toBeTruthy();
    expect(
      screen.queryByTestId('draft-suggestion-dismiss-replace-img-2')
    ).toBeNull();

    fireEvent.click(screen.getByTestId('draft-suggestion-apply-title'));
    expect(ds.applyField).toHaveBeenCalledWith('title');

    fireEvent.click(screen.getByTestId('draft-suggestion-dismiss-description'));
    expect(ds.dismissSuggestion).toHaveBeenCalledWith('description');

    fireEvent.click(screen.getByTestId('draft-suggestion-start-cleanup-img-1'));
    expect(ds.startCleanup).toHaveBeenCalledWith('img-1');

    fireEvent.click(screen.getByTestId('draft-suggestion-dismiss-cleanup-img-1'));
    expect(ds.dismissSuggestion).toHaveBeenCalledWith('image', 'img-1');

    fireEvent.click(screen.getByTestId('draft-ready-accept-res-1'));
    expect(ds.acceptCleanedPhoto).toHaveBeenCalledWith(
      view.readyCleanedPhotos[0]
    );

    fireEvent.click(screen.getByTestId('draft-ready-reject-res-1'));
    expect(ds.rejectCleanedPhoto).toHaveBeenCalledWith(
      view.readyCleanedPhotos[0]
    );
  });

  it('shows open cleanup status in FR', async () => {
    await i18n.changeLanguage('fr');
    const ds = makeDraftSuggestions({
      itemId: 'item-1',
      attestationId: null,
      verdict: null,
      reason: null,
      issues: [],
      suggestions: {
        proposedTitle: null,
        proposedDescription: null,
        imageActions: [],
      },
      suggestionDecisions: {},
      confidence: null,
      expiresAt: null,
      readyCleanedPhotos: [],
      openCleanupJobStatus: 'processing',
    });
    renderUi(<FirstSaleItemDraftSuggestionsCard draftSuggestions={ds} />);
    expect(screen.getByText('Suggestions avant de publier')).toBeTruthy();
    expect(screen.getByTestId('draft-cleanup-running-status')).toBeTruthy();
  });
});

describe('FirstSaleItemSuccessStep instant approval confirmation', () => {
  afterEach(async () => {
    cleanup();
    await i18n.changeLanguage('en');
  });

  it('shows live confirmation in EN and FR when moderationStatus is approved', async () => {
    renderUi(
      <FirstSaleItemSuccessStep
        item={{
          id: 'item-1',
          name: 'Wireless Headphones',
          price: 25000,
          currency: 'XAF',
          moderationStatus: 'approved',
        }}
        locationName="Douala"
      />
    );
    expect(screen.getByText('Your product is live')).toBeTruthy();
    expect(
      screen.getByText(
        'Wireless Headphones is stocked at Douala and live in your store.'
      )
    ).toBeTruthy();

    cleanup();
    await i18n.changeLanguage('fr');
    renderUi(
      <FirstSaleItemSuccessStep
        item={{
          id: 'item-1',
          name: 'Casque sans fil',
          price: 25000,
          currency: 'XAF',
          moderationStatus: 'approved',
        }}
        locationName="Douala"
      />
    );
    expect(screen.getByText('Votre produit est en ligne')).toBeTruthy();
    expect(
      screen.getByText(
        'Casque sans fil est en stock à Douala et visible dans votre boutique.'
      )
    ).toBeTruthy();
  });

  it('keeps submitted-for-approval copy when moderationStatus is pending', () => {
    renderUi(
      <FirstSaleItemSuccessStep
        item={{
          id: 'item-1',
          name: 'Wireless Headphones',
          price: 25000,
          currency: 'XAF',
          moderationStatus: 'pending',
        }}
        intent="additional"
      />
    );
    expect(screen.getByText('Product submitted for approval')).toBeTruthy();
  });
});
