import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithProviders } from '../../../../__tests__/test-utils';
import { ThemeProvider } from '../../../../contexts/ThemeContext';
import { AiSuggestionCard } from '../AiSuggestionCard';
import type { ReviewQueueEntry } from '../../../../types/reviewQueue';
import type { SuggestionDetail } from '../../../../hooks/business/useAiSuggestionCards';

// The buyer-price line reads the commission rate over the network; not under test here.
jest.mock('../../BuyerPriceHint', () => ({ BuyerPriceLine: () => null }));

const entry: ReviewQueueEntry = {
  item_id: 'i1',
  name: 'red shoes',
  moderation_status: 'proposal_pending',
  thumbnail_url: null,
  section: 'ready',
  waiting_on_photo_review: false,
  photos: null,
  proposal: { has_title: true, has_description: true, has_price: true },
  updated_at: '2026-12-13T00:00:00Z',
};

const ready: SuggestionDetail = {
  state: 'ready',
  payload: {
    item: {
      id: 'i1',
      name: 'red shoes',
      description: 'nice',
      price: 5000,
      currency: 'XAF',
      moderation_status: 'proposal_pending',
      item_images: [],
    },
    proposal: {
      id: 'p1',
      decision_reason: null,
      proposed_title: 'Red leather sneakers',
      proposed_description: 'Soft red leather sneakers.',
      price_review: { flagged: true, message: null, suggested_price: 4500 },
    },
  },
};

async function renderCard(detail: SuggestionDetail | undefined) {
  const handlers = { onAccept: jest.fn(), onIgnore: jest.fn(), onRetry: jest.fn(), onEdit: jest.fn() };
  await renderWithProviders(
    <ThemeProvider>
      <AiSuggestionCard entry={entry} detail={detail} {...handlers} />
    </ThemeProvider>
  );
  return handlers;
}

describe('AiSuggestionCard', () => {
  it('shows only the suggested fields, all checked, with Accept all', async () => {
    const h = await renderCard(ready);
    expect(screen.getByTestId('ai-suggestion-field-title')).toBeTruthy();
    expect(screen.getByTestId('ai-suggestion-field-price')).toBeTruthy();
    expect(screen.getByTestId('ai-suggestion-field-description')).toBeTruthy();
    expect(screen.getByText('Accept all')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('ai-suggestion-accept-i1'));
    expect(h.onAccept).toHaveBeenCalledWith({
      applyTitle: true,
      applyDescription: true,
      applyPrice: true,
      price: 4500,
    });
  });

  it('accepts only the fields left checked', async () => {
    const h = await renderCard(ready);
    await fireEvent.press(screen.getByTestId('ai-suggestion-field-description'));
    await fireEvent.press(screen.getByTestId('ai-suggestion-field-price'));
    expect(screen.getByText('Accept selected')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('ai-suggestion-accept-i1'));
    expect(h.onAccept).toHaveBeenCalledWith({ applyTitle: true, applyDescription: false });
  });

  it('Ignore keeps everything', async () => {
    const h = await renderCard(ready);
    await fireEvent.press(screen.getByTestId('ai-suggestion-ignore-i1'));
    expect(h.onIgnore).toHaveBeenCalledTimes(1);
    expect(h.onAccept).not.toHaveBeenCalled();
  });

  it('shows a skeleton while loading and a retry after a failure', async () => {
    await renderCard({ state: 'loading' });
    expect(screen.getByTestId('ai-suggestion-loading')).toBeTruthy();
  });

  it('retries a failed load', async () => {
    const h = await renderCard({ state: 'error' });
    await fireEvent.press(screen.getByText('Try again'));
    expect(h.onRetry).toHaveBeenCalledTimes(1);
  });
  it('shows Approved & live badge and Reject button for already-approved items with optional suggestions', async () => {
    const approvedEntry: ReviewQueueEntry = {
      ...entry,
      moderation_status: 'approved',
    };
    if (ready.state !== 'ready') throw new Error('fixture');
    const approvedDetail: SuggestionDetail = {
      state: 'ready',
      payload: {
        ...ready.payload,
        item: { ...ready.payload.item!, moderation_status: 'approved' },
      },
    };
    const handlers = {
      onAccept: jest.fn(),
      onIgnore: jest.fn(),
      onRetry: jest.fn(),
      onEdit: jest.fn(),
    };
    await renderWithProviders(
      <ThemeProvider>
        <AiSuggestionCard entry={approvedEntry} detail={approvedDetail} {...handlers} />
      </ThemeProvider>
    );
    expect(screen.getByTestId('ai-suggestion-approved-chip')).toBeTruthy();
    expect(screen.getByText('Approved & live')).toBeTruthy();
    expect(screen.getByText('Reject')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('ai-suggestion-ignore-i1'));
    expect(handlers.onIgnore).toHaveBeenCalledTimes(1);
  });
});
