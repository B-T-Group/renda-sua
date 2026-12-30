import { act, cleanup, render } from '@testing-library/react';
import React from 'react';
import {
  PHOTO_QUALITY_RECHECK_DELAY_MS,
  useDraftSuggestions,
  type UseDraftSuggestionsResult,
} from './useDraftSuggestions';

const mockGet = jest.fn();
const mockDismiss = jest.fn();
const pending = {
  itemId: 'item-1',
  suggestions: { proposedTitle: null, proposedDescription: null, imageActions: [] },
  suggestionDecisions: {},
  readyCleanedPhotos: [],
  openCleanupJobStatus: null,
  photoQuality: [
    { imageId: 'img-1', imageUrl: '', isMain: true, status: 'pending', issues: [], aiIssues: [] },
  ],
};

jest.mock('./useItems', () => {
  const items = {
    getDraftSuggestions: (...args: unknown[]) => mockGet(...args),
    dismissDraftSuggestion: (...args: unknown[]) => mockDismiss(...args),
    applyDraftSuggestion: jest.fn(),
  };
  return { useItems: () => items };
});
jest.mock('./useAiImageCleanup', () => ({ useAiImageCleanup: () => ({}) }));

describe('useDraftSuggestions photo quality recheck', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockGet.mockReset();
    mockDismiss.mockReset();
  });
  afterEach(() => {
    cleanup();
    jest.useRealTimers();
  });

  it('rechecks once even if the draft changes before the delay ends', async () => {
    mockGet.mockResolvedValueOnce(pending).mockResolvedValue({
      ...pending,
      photoQuality: [{ ...pending.photoQuality[0], status: 'scored' }],
    });
    mockDismiss.mockResolvedValue({ ...pending });
    let hook!: UseDraftSuggestionsResult;
    function Probe() {
      hook = useDraftSuggestions({ itemId: 'item-1', businessId: 'b1' });
      return null;
    }
    render(<Probe />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(mockGet).toHaveBeenCalledTimes(1);

    await act(async () => {
      jest.advanceTimersByTime(1000);
      await hook.dismissSuggestion('title');
    });
    await act(async () => {
      jest.advanceTimersByTime(PHOTO_QUALITY_RECHECK_DELAY_MS);
    });
    expect(mockGet).toHaveBeenCalledTimes(2);

    await act(async () => {
      jest.advanceTimersByTime(PHOTO_QUALITY_RECHECK_DELAY_MS * 3);
    });
    expect(mockGet).toHaveBeenCalledTimes(2);
  });
});
