import React from 'react';
import { act, fireEvent, screen } from '@testing-library/react-native';
import i18n from '@/i18n';
import { renderWithProviders } from '../../../../__tests__/test-utils';
import { ThemeProvider } from '../../../../contexts/ThemeContext';
import type { DraftSuggestionsView } from '../../../../utils/draftSuggestions';
import { PhotoQualityWarningCard } from '../PhotoQualityWarningCard';

const view: DraftSuggestionsView = {
  itemId: 'i', attestationId: null, verdict: null, reason: null, issues: [],
  suggestions: { proposedTitle: null, proposedDescription: null, imageActions: [] },
  suggestionDecisions: {}, confidence: null, expiresAt: null, readyCleanedPhotos: [], openCleanupJobStatus: null,
  photoQuality: [{ imageId: 'a', imageUrl: 'https://x/a.jpg', isMain: true, status: 'scored', score: 60, issues: ['blurry'], aiIssues: [] }],
};


describe('PhotoQualityWarningCard', () => {
  it('is translated to French', async () => {
    await renderWithProviders(<ThemeProvider><PhotoQualityWarningCard view={view} onRetake={jest.fn()} /></ThemeProvider>);
    await act(async () => {
      await i18n.changeLanguage('fr');
    });
    expect(screen.getByText('Utiliser quand même')).toBeTruthy();
    await act(async () => {
      await i18n.changeLanguage('en');
    });
  });
  it('offers Retake and hides the warning after Use anyway', async () => {
    await i18n.changeLanguage('en');
    const onRetake = jest.fn();
    const onKeep = jest.fn();
    await renderWithProviders(<ThemeProvider><PhotoQualityWarningCard view={view} onRetake={onRetake} onKeep={onKeep} /></ThemeProvider>);
    expect(screen.getByText('This photo looks blurry. Retake it?')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('photo-quality-retake-a'));
    expect(onRetake).toHaveBeenCalledWith(expect.objectContaining({ imageId: 'a', issue: 'blurry' }));
    await fireEvent.press(screen.getByTestId('photo-quality-keep-a'));
    expect(onKeep).toHaveBeenCalledWith('a');
    expect(screen.queryByTestId('photo-quality-warnings')).toBeNull();
  });
});
