import React from 'react';
import { act, fireEvent, screen } from '@testing-library/react-native';
import i18n from '@/i18n';
import { renderWithProviders } from '../../../../__tests__/test-utils';
import { ThemeProvider } from '../../../../contexts/ThemeContext';
import type { UseDraftSuggestionsResult } from '../../../../hooks/business/useDraftSuggestions';
import {
  deriveDraftSuggestionItems,
  type DraftSuggestionsView,
} from '../../../../utils/draftSuggestions';
import { AddItemDraftSuggestionsCard } from '../AddItemDraftSuggestionsCard';
import { AddItemSuccessStep } from '../AddItemSuccessStep';

jest.mock('lottie-react-native', () => {
  const React = require('react');
  return {
    __esModule: true,
    default: React.forwardRef((_props: any, _ref: any) => null),
  };
});
jest.mock('../ProductEnrichmentNudge', () => ({
  ProductEnrichmentNudge: () => null,
}));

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

function wrap(ui: React.ReactElement) {
  return renderWithProviders(<ThemeProvider>{ui}</ThemeProvider>);
}

afterEach(async () => {
  await i18n.changeLanguage('en');
});

describe('AddItemDraftSuggestionsCard', () => {
  it('renders nothing when there are no pending suggestions or cleanup items', async () => {
    const ds = makeDraftSuggestions(null);
    await wrap(<AddItemDraftSuggestionsCard draftSuggestions={ds} />);
    expect(screen.queryByTestId('draft-suggestions-card')).toBeNull();
  });

  it('renders title, description, cleanup, replace_required, ready photos and open cleanup status in EN', async () => {
    const view: DraftSuggestionsView = {
      itemId: 'item-1',
      attestationId: 'att-1',
      verdict: 'propose',
      reason: null,
      issues: [],
      suggestions: {
        proposedTitle: 'Bluetooth Portable Speaker',
        proposedDescription: 'Compact speaker with clear bass.',
        imageActions: [
          { imageId: 'img-clean', action: 'cleanup', note: 'Brighten background' },
          { imageId: 'img-bad', action: 'replace_required', note: 'Photo is blurry' },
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
    await wrap(<AddItemDraftSuggestionsCard draftSuggestions={ds} />);

    expect(screen.getByTestId('draft-suggestions-card')).toBeTruthy();
    expect(screen.getByText('Suggestions before you publish')).toBeTruthy();
    expect(screen.getByText('Bluetooth Portable Speaker')).toBeTruthy();
    expect(screen.getByText('Compact speaker with clear bass.')).toBeTruthy();
    // The AI note is never shown; fixed copy is used instead.
    expect(screen.queryByText('Photo is blurry')).toBeNull();
    expect(
      screen.getByText('Use a clearer photo to get approved faster')
    ).toBeTruthy();
    expect(
      screen.getByText(
        'Show the whole product, well lit, on a plain background.'
      )
    ).toBeTruthy();
    expect(screen.queryByText(/instant approval/i)).toBeNull();

    // replace_required must NOT have a dismiss button
    expect(
      screen.queryByTestId('draft-suggestion-dismiss-replace-img-bad')
    ).toBeNull();

    await fireEvent.press(screen.getByTestId('draft-suggestion-apply-title'));
    expect(ds.applyField).toHaveBeenCalledWith('title');

    await fireEvent.press(screen.getByTestId('draft-suggestion-dismiss-description'));
    expect(ds.dismissSuggestion).toHaveBeenCalledWith('description');

    await fireEvent.press(
      screen.getByTestId('draft-suggestion-start-cleanup-img-clean')
    );
    expect(ds.startCleanup).toHaveBeenCalledWith('img-clean');

    await fireEvent.press(
      screen.getByTestId('draft-suggestion-dismiss-cleanup-img-clean')
    );
    expect(ds.dismissSuggestion).toHaveBeenCalledWith('image', 'img-clean');

    await fireEvent.press(screen.getByTestId('draft-ready-accept-res-1'));
    expect(ds.acceptCleanedPhoto).toHaveBeenCalledWith(
      view.readyCleanedPhotos[0]
    );

    await fireEvent.press(screen.getByTestId('draft-ready-reject-res-1'));
    expect(ds.rejectCleanedPhoto).toHaveBeenCalledWith(
      view.readyCleanedPhotos[0]
    );
  });

  it('shows open cleanup status in FR with typographic apostrophes', async () => {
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
    await wrap(<AddItemDraftSuggestionsCard draftSuggestions={ds} />);

    expect(screen.getByText('Suggestions avant de publier')).toBeTruthy();
    expect(screen.getByTestId('draft-cleanup-running-status')).toBeTruthy();
    expect(
      screen.getByText(/Le nettoyage de la photo est toujours en cours/)
    ).toBeTruthy();
  });
});

describe('AddItemDraftSuggestionsCard replace-photo suggestion', () => {
  const view: DraftSuggestionsView = {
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
          imageId: 'img-bad',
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
        imageId: 'img-bad',
        imageUrl: 'https://img/bad.jpg',
        isMain: true,
        status: 'scored',
        score: 70,
        issues: [],
        aiIssues: [],
      },
    ],
  };

  it('never shows the AI note, even when it asks for price and weight in the photo', async () => {
    await wrap(<AddItemDraftSuggestionsCard draftSuggestions={makeDraftSuggestions(view)} />);
    expect(screen.queryByText(/price and weight/i)).toBeNull();
    expect(
      screen.getByText('Show the whole product, well lit, on a plain background.')
    ).toBeTruthy();
    expect(screen.getByTestId('draft-suggestion-replace-thumb-img-bad')).toBeTruthy();
  });

  it('opens the retake flow from Replace photo and hides the suggestion on Use anyway', async () => {
    const onReplacePhoto = jest.fn();
    await wrap(
      <AddItemDraftSuggestionsCard
        draftSuggestions={makeDraftSuggestions(view)}
        onReplacePhoto={onReplacePhoto}
      />
    );
    await fireEvent.press(screen.getByTestId('draft-suggestion-replace-photo-img-bad'));
    expect(onReplacePhoto).toHaveBeenCalledWith({
      imageId: 'img-bad',
      imageUrl: 'https://img/bad.jpg',
      isMain: true,
    });

    await fireEvent.press(screen.getByTestId('draft-suggestion-keep-photo-img-bad'));
    expect(screen.queryByTestId('draft-suggestion-replace-img-bad')).toBeNull();
    // Nothing else to suggest, so the whole card goes away.
    expect(screen.queryByTestId('draft-suggestions-card')).toBeNull();
  });

  it('shows the fixed French copy', async () => {
    await i18n.changeLanguage('fr');
    await wrap(
      <AddItemDraftSuggestionsCard
        draftSuggestions={makeDraftSuggestions(view)}
        onReplacePhoto={jest.fn()}
      />
    );
    expect(
      screen.getByText('Utilisez une photo plus nette pour une approbation plus rapide')
    ).toBeTruthy();
    expect(screen.getByText('Remplacer la photo')).toBeTruthy();
    expect(screen.getByText('Utiliser quand même')).toBeTruthy();
  });
});

describe('AddItemSuccessStep instant approval confirmation', () => {
  const baseProps = {
    businessName: 'Boutique Test',
    locationName: 'Douala',
    onBackToItems: jest.fn(),
    onBackToDashboard: jest.fn(),
    onViewItem: jest.fn(),
  };

  it('shows live confirmation in EN when moderationStatus is approved', async () => {
    await wrap(
      <AddItemSuccessStep
        {...baseProps}
        item={{
          id: 'item-1',
          name: 'Bluetooth speaker',
          price: 45000,
          currency: 'XAF',
          moderationStatus: 'approved',
        }}
      />
    );
    expect(screen.getByText('Your item is live')).toBeTruthy();
    expect(
      screen.getByText('Buyers can find and order it right away.')
    ).toBeTruthy();
  });

  it('shows live confirmation in FR when moderationStatus is approved', async () => {
    await i18n.changeLanguage('fr');
    await wrap(
      <AddItemSuccessStep
        {...baseProps}
        item={{
          id: 'item-1',
          name: 'Enceinte Bluetooth',
          price: 45000,
          currency: 'XAF',
          moderationStatus: 'approved',
        }}
      />
    );
    expect(screen.getByText('Votre article est en ligne')).toBeTruthy();
    expect(
      screen.getByText(
        'Les acheteurs peuvent le trouver et le commander dès maintenant.'
      )
    ).toBeTruthy();
  });

  it('keeps under-review copy when moderationStatus is pending', async () => {
    await wrap(
      <AddItemSuccessStep
        {...baseProps}
        item={{
          id: 'item-1',
          name: 'Bluetooth speaker',
          price: 45000,
          currency: 'XAF',
          moderationStatus: 'pending',
        }}
      />
    );
    expect(screen.getByText('It’s in your store')).toBeTruthy();
    expect(
      screen.getByText('Buyers can find it once our team approves it.')
    ).toBeTruthy();
  });
});
