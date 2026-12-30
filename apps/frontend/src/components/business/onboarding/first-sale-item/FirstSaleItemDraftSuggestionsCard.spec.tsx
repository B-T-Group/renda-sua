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
    expect(screen.queryByText('Image too dark')).toBeNull();
    expect(
      screen.getByText('Use a clearer photo to get approved faster')
    ).toBeTruthy();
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
    expect(screen.getByText('Live now')).toBeTruthy();
    expect(
      screen.getByText('Buyers can see and order it right away.')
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
    expect(screen.getByText('En ligne maintenant')).toBeTruthy();
    expect(
      screen.getByText(
        'Les clients peuvent le voir et le commander dès maintenant.'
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
    expect(screen.getByText('In review')).toBeTruthy();
    expect(
      screen.getByText('We’ll email you when it’s approved.')
    ).toBeTruthy();
  });
});

describe('FirstSaleItemDraftSuggestionsCard replace-photo suggestion', () => {
  const view = {
    itemId: 'item-1',
    attestationId: 'att-1',
    verdict: 'propose',
    reason: null,
    issues: [],
    suggestions: {
      proposedTitle: null,
      proposedDescription: null,
      imageActions: [
        {
          imageId: 'img-2',
          action: 'replace_required',
          note: 'Better image with price and weight visible.',
        },
      ],
    },
    suggestionDecisions: {},
    confidence: null,
    expiresAt: null,
    readyCleanedPhotos: [],
    openCleanupJobStatus: null,
    photoQuality: [
      {
        imageId: 'img-2',
        imageUrl: 'https://img/bad.jpg',
        isMain: true,
        status: 'scored',
        score: 70,
        issues: [],
        aiIssues: [],
      },
    ],
  } as unknown as DraftSuggestionsView;

  afterEach(async () => {
    cleanup();
    await i18n.changeLanguage('en');
  });

  it('shows fixed copy instead of the AI note and replaces the photo from the button', () => {
    const onReplacePhoto = jest.fn();
    renderUi(
      <FirstSaleItemDraftSuggestionsCard
        draftSuggestions={makeDraftSuggestions(view)}
        onReplacePhoto={onReplacePhoto}
      />
    );
    expect(screen.queryByText(/price and weight/i)).toBeNull();
    expect(screen.queryByText(/instant approval/i)).toBeNull();
    expect(
      screen.getByText('Show the whole product, well lit, on a plain background.')
    ).toBeTruthy();

    const file = new File(['x'], 'new.jpg', { type: 'image/jpeg' });
    fireEvent.change(screen.getByTestId('draft-suggestion-replace-file'), {
      target: { files: [file] },
    });
    // No target chosen yet: nothing happens.
    expect(onReplacePhoto).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('draft-suggestion-replace-photo-img-2'));
    fireEvent.change(screen.getByTestId('draft-suggestion-replace-file'), {
      target: { files: [file] },
    });
    expect(onReplacePhoto).toHaveBeenCalledWith(
      { imageId: 'img-2', imageUrl: 'https://img/bad.jpg', isMain: true },
      file
    );
  });

  it('hides the suggestion and the card on Use anyway', () => {
    renderUi(
      <FirstSaleItemDraftSuggestionsCard
        draftSuggestions={makeDraftSuggestions(view)}
        onReplacePhoto={jest.fn()}
      />
    );
    fireEvent.click(screen.getByTestId('draft-suggestion-keep-photo-img-2'));
    expect(screen.queryByTestId('draft-suggestions-card')).toBeNull();
  });

  it('shows the fixed French copy', async () => {
    await i18n.changeLanguage('fr');
    renderUi(
      <FirstSaleItemDraftSuggestionsCard
        draftSuggestions={makeDraftSuggestions(view)}
        onReplacePhoto={jest.fn()}
      />
    );
    expect(
      screen.getByText('Utilisez une photo plus nette pour une approbation plus rapide')
    ).toBeTruthy();
    expect(screen.getByText('Remplacer la photo')).toBeTruthy();
  });
});
