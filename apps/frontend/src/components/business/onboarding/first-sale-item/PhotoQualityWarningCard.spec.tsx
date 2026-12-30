import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import i18n from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import en from '../../../../../public/locales/en.json';
import fr from '../../../../../public/locales/fr.json';
import type { DraftSuggestionsView } from '../../../../utils/draftSuggestions';
import PhotoQualityWarningCard from './PhotoQualityWarningCard';

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    lng: 'en',
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
    resources: { en: { translation: en }, fr: { translation: fr } },
  });
}

const view: DraftSuggestionsView = {
  itemId: 'i', attestationId: null, verdict: null, reason: null, issues: [],
  suggestions: { proposedTitle: null, proposedDescription: null, imageActions: [] },
  suggestionDecisions: {}, confidence: null, expiresAt: null, readyCleanedPhotos: [], openCleanupJobStatus: null,
  photoQuality: [{ imageId: 'a', imageUrl: 'https://x/a.jpg', isMain: true, status: 'scored', score: 60, issues: ['blurry'], aiIssues: [] }],
};

const ui = (v: DraftSuggestionsView | null, onReplace = jest.fn()) =>
  render(<I18nextProvider i18n={i18n}><PhotoQualityWarningCard view={v} onReplace={onReplace} /></I18nextProvider>);

describe('PhotoQualityWarningCard', () => {
  afterEach(async () => {
    cleanup();
    await i18n.changeLanguage('en');
  });
  it('renders nothing without warnings', () => {
    ui(null);
    expect(screen.queryByTestId('photo-quality-warnings')).toBeNull();
  });
  it('passes the chosen replacement and hides a kept photo', () => {
    const onReplace = jest.fn();
    ui(view, onReplace);
    expect(screen.getByText('This photo looks blurry. Retake it?')).toBeTruthy();
    fireEvent.click(screen.getByText('Choose another'));
    const file = new File(['x'], 'b.jpg', { type: 'image/jpeg' });
    fireEvent.change(screen.getByTestId('photo-quality-file'), { target: { files: [file] } });
    expect(onReplace).toHaveBeenCalledWith(expect.objectContaining({ imageId: 'a' }), file);
    fireEvent.click(screen.getByText('Use anyway'));
    expect(screen.queryByTestId('photo-quality-warnings')).toBeNull();
  });
  it('is translated to French', async () => {
    await i18n.changeLanguage('fr');
    ui(view);
    expect(screen.getByText('Utiliser quand même')).toBeTruthy();
  });
});
