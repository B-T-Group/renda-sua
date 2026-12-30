import React from 'react';
import { screen } from '@testing-library/react-native';
import i18n from '@/i18n';
import { renderWithProviders } from '../../../../__tests__/test-utils';
import { ThemeProvider } from '../../../../contexts/ThemeContext';
import { AddItemSuccessStep } from '../AddItemSuccessStep';
import { AddItemBuildingStep } from '../AddItemBuildingStep';
import { BusinessListingWizardShell } from '../../BusinessListingWizardShell';
import { PhotoQualityWarningCard } from '../PhotoQualityWarningCard';
import { AddItemDraftSuggestionsCard } from '../AddItemDraftSuggestionsCard';
import { deriveDraftSuggestionItems, type DraftSuggestionsView } from '../../../../utils/draftSuggestions';

jest.mock('lottie-react-native', () => {
  const React = require('react');
  return {
    __esModule: true,
    default: React.forwardRef((_props: unknown, _ref: unknown) => null),
  };
  it('renders a single unified photo warning per photo and hides duplicates in suggestions card', async () => {
    const view = {
      itemId: 'item-u1',
      attestationId: 'att-1',
      verdict: 'propose',
      reason: null,
      issues: [],
      suggestions: {
        proposedTitle: 'Cleaner Bottle Title',
        proposedDescription: 'Cleaner bottle description',
        imageActions: [
          { imageId: 'img-1', action: 'replace_required', note: 'too dark' },
        ],
      },
      suggestionDecisions: {},
      confidence: null,
      expiresAt: null,
      readyCleanedPhotos: [],
      openCleanupJobStatus: null,
      photoQuality: [
        {
          imageId: 'img-1',
          imageUrl: 'https://cdn/1.jpg',
          isMain: true,
          status: 'scored',
          score: 30,
          issues: ['blurry'],
          aiIssues: [],
        },
      ],
    } as unknown as DraftSuggestionsView;

    await wrap(
      <>
        <PhotoQualityWarningCard
          view={view}
          onRetake={jest.fn()}
        />
        <AddItemDraftSuggestionsCard
          draftSuggestions={{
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
          }}
          hideReplaceActions
          hideFieldSuggestions
        />
      </>
    );

    expect(screen.getAllByTestId('photo-quality-img-1')).toHaveLength(1);
    expect(screen.getByText('Use a clearer photo to get approved faster')).toBeTruthy();
    expect(screen.getByText('Replace photo')).toBeTruthy();
    expect(screen.queryByTestId('draft-suggestions-card')).toBeNull();
  });
});

jest.mock('../ProductEnrichmentNudge', () => ({
  ProductEnrichmentNudge: () => null,
}));

function wrap(ui: React.ReactElement) {
  return renderWithProviders(<ThemeProvider>{ui}</ThemeProvider>);
}

describe('Add-item photo flow UX improvements', () => {
  afterEach(async () => {
    await i18n.changeLanguage('en');
  });

  it('shows buyerPrice instead of seller net price on the Done screen', async () => {
    await wrap(
      <AddItemSuccessStep
        item={{
          id: 'item-1',
          name: 'Black Bottle',
          price: 44,
          buyerPrice: 50,
          currency: 'CAD',
          moderationStatus: 'approved',
        }}
        onBackToItems={jest.fn()}
        onBackToDashboard={jest.fn()}
        onViewItem={jest.fn()}
      />
    );
    expect(screen.getByText('Live now')).toBeTruthy();
    expect(screen.getByText(/50/)).toBeTruthy();
    expect(screen.queryByText(/44/)).toBeNull();
  });

  it('shows FR in-review copy when pending approval', async () => {
    await i18n.changeLanguage('fr');
    await wrap(
      <AddItemSuccessStep
        item={{
          id: 'item-2',
          name: 'Bouteille noire',
          price: 50,
          buyerPrice: 50,
          currency: 'CAD',
          moderationStatus: 'pending',
        }}
        onBackToItems={jest.fn()}
        onBackToDashboard={jest.fn()}
        onViewItem={jest.fn()}
      />
    );
    expect(screen.getByText('En cours de vérification')).toBeTruthy();
    expect(
      screen.getByText('Nous vous enverrons un e-mail dès qu’il sera approuvé.')
    ).toBeTruthy();
  });

  it('shows Open draft and Home resume guidance when saved as draft', async () => {
    await wrap(
      <AddItemSuccessStep
        item={{ id: 'item-3', name: 'Draft Bottle', price: 50, currency: 'CAD' }}
        savedAsDraft
        onBackToItems={jest.fn()}
        onBackToDashboard={jest.fn()}
        onViewItem={jest.fn()}
      />
    );
    expect(screen.getByText('Draft saved')).toBeTruthy();
    expect(screen.getByText('Open draft')).toBeTruthy();
    expect(screen.getByText(/Resume it from Home/)).toBeTruthy();
  });

  it('shows the friendly connection message instead of raw technical error text', async () => {
    await wrap(
      <AddItemBuildingStep
        stages={[
          { key: 'upload', status: 'error', detail: 'Network request failed' },
          { key: 'draft', status: 'pending' },
          { key: 'analyze', status: 'pending' },
        ]}
        failed
        timedOut={false}
        error="Network request failed"
        onRetry={jest.fn()}
        onBackToPhotos={jest.fn()}
        disableAnimation
      />
    );
    expect(
      screen.getByText(
        'Check your connection and try again. Your photos are still here.'
      )
    ).toBeTruthy();
    expect(screen.queryByText('Network request failed')).toBeNull();
  });

  it('hides step progress when hideProgress is true and labels Start over', async () => {
    await wrap(
      <BusinessListingWizardShell
        title="Add an item"
        stepIndex={0}
        stepCount={2}
        stepLabel="Getting ready"
        progressLabel="Step 1 of 2"
        hideProgress
        onBack={jest.fn()}
        onRestart={jest.fn()}
      >
        <></>
      </BusinessListingWizardShell>
    );
    expect(screen.queryByText(/Step 1 of 2/)).toBeNull();
    expect(screen.getByLabelText('Start over')).toBeTruthy();
    expect(screen.getByText('Start over')).toBeTruthy();
  });
});
