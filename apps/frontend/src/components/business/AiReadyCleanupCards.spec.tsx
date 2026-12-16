import { ThemeProvider } from '@mui/material/styles';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import i18n from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import en from '../../../public/locales/en.json';
import fr from '../../../public/locales/fr.json';
import { theme } from '../../theme/theme';
import type { AiReadyCleanupCard } from '../../utils/aiReadyCleanup';
import AiReadyCleanupCards from './AiReadyCleanupCards';

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    lng: 'en',
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
    resources: { en: { translation: en }, fr: { translation: fr } },
  });
}

const card: AiReadyCleanupCard = {
  id: 'r1',
  jobId: 'job-1',
  itemName: 'Red sneakers',
  cleanedUrl: 'https://img/c1.jpg',
  originalUrl: 'https://img/o1.jpg',
  at: 1,
};

function setup(extra: Partial<React.ComponentProps<typeof AiReadyCleanupCards>> = {}) {
  const handlers = { onOpen: jest.fn(), onAccept: jest.fn(), onReject: jest.fn() };
  render(
    <ThemeProvider theme={theme}>
      <I18nextProvider i18n={i18n}>
        <AiReadyCleanupCards
          cards={[card]}
          busyId={null}
          failedId={null}
          done={{}}
          {...handlers}
          {...extra}
        />
      </I18nextProvider>
    </ThemeProvider>
  );
  return handlers;
}

describe('AiReadyCleanupCards', () => {
  afterEach(async () => {
    cleanup();
    await i18n.changeLanguage('en');
  });

  it('renders nothing without cards', () => {
    setup({ cards: [] });
    expect(screen.queryByTestId('ai-ready-section')).toBeNull();
  });

  it('shows the new photo, the item name and both actions', () => {
    const h = setup();
    expect(screen.getByText('Your photo just got a glow-up')).toBeTruthy();
    expect(screen.getByText(/Red sneakers/)).toBeTruthy();
    fireEvent.click(screen.getByTestId('ai-ready-accept-r1'));
    expect(h.onAccept).toHaveBeenCalledWith(card);
    fireEvent.click(screen.getByTestId('ai-ready-reject-r1'));
    expect(h.onReject).toHaveBeenCalledWith(card);
  });

  it('opens the before / after page when the card is clicked', () => {
    const h = setup();
    fireEvent.click(screen.getByText('Your photo just got a glow-up'));
    expect(h.onOpen).toHaveBeenCalledWith(card);
  });

  it('swaps the buttons for a confirmation once done', () => {
    setup({ done: { r1: 'accepted' } });
    expect(screen.getByText('Photo updated')).toBeTruthy();
    expect(screen.queryByTestId('ai-ready-accept-r1')).toBeNull();
  });

  it('shows an inline error and keeps the buttons on failure', () => {
    setup({ failedId: 'r1' });
    expect(screen.getByRole('alert').textContent).toContain('Something went wrong');
    expect(screen.getByTestId('ai-ready-accept-r1')).toBeTruthy();
  });

  it('shows the cleaned photo uncropped, sized to the photo aspect', () => {
    setup();
    const wrap = screen.getByTestId('ai-ready-photo-r1');
    const image = wrap.querySelector('img');
    expect(image).toBeTruthy();
    Object.defineProperty(image as HTMLImageElement, 'naturalWidth', { value: 1600 });
    Object.defineProperty(image as HTMLImageElement, 'naturalHeight', { value: 800 });
    fireEvent.load(image as HTMLImageElement);
    expect(wrap).toHaveAttribute('data-aspect', '2');
  });

  it('speaks French with a non-breaking space inside the guillemets', async () => {
    await i18n.changeLanguage('fr');
    setup();
    expect(screen.getByText('Accepter')).toBeTruthy();
    expect(screen.getByText('Garder l’original')).toBeTruthy();
    expect(
      screen.getByText(/«\u00a0Red sneakers\u00a0»/, { normalizer: (text) => text })
    ).toBeTruthy();
  });
});
