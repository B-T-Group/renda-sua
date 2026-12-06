import { ThemeProvider } from '@mui/material/styles';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { theme } from '../../theme/theme';
import BusinessReelsMinePage from './BusinessReelsMinePage';

const mockGet = jest.fn();
const mockPost = jest.fn();
const mockDelete = jest.fn();
export const i18nState: { locale: 'en' | 'fr' } = { locale: 'en' };

jest.mock('../../hooks/useApiClient', () => {
  const api = {
    get: (...args: unknown[]) => mockGet(...args),
    post: (...args: unknown[]) => mockPost(...args),
    delete: (...args: unknown[]) => mockDelete(...args),
  };
  return { useApiClient: () => api };
});

jest.mock('react-i18next', () => ({
  useTranslation: () => {
    const { i18nState: state } = require('./BusinessReelsMinePage.spec');
    const dictionaries = {
      en: require('../../../public/locales/en.json'),
      fr: require('../../../public/locales/fr.json'),
    };
    return {
      t: (key: string, fallbackOrOpts?: string | Record<string, unknown>) => {
        let node: unknown = dictionaries[state.locale as 'en' | 'fr'];
        for (const part of key.split('.')) {
          node =
            node && typeof node === 'object'
              ? (node as Record<string, unknown>)[part]
              : undefined;
        }
        if (typeof node === 'string') return node;
        return typeof fallbackOrOpts === 'string' ? fallbackOrOpts : key;
      },
      i18n: { language: state.locale },
    };
  },
}));

function renderPage(lng: 'en' | 'fr' = 'en') {
  i18nState.locale = lng;
  return render(
    <MemoryRouter>
      <ThemeProvider theme={theme}>
        <BusinessReelsMinePage />
      </ThemeProvider>
    </MemoryRouter>
  );
}

const failedReel = {
  id: 'reel-failed',
  subject_title: 'Certified Organic Rosehip Oil',
  subject_type: 'item',
  subject_id: 'item-1',
  generation_source: 'ai',
  processing_status: 'failed',
  processing_error_category: 'provider_quota',
  generation_retry_count: 0,
  can_retry_generation: true,
};

describe('BusinessReelsMinePage failed AI reel', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    cleanup();
    i18nState.locale = 'en';
    mockGet.mockResolvedValue({ data: [failedReel] });
  });

  it('shows friendly copy and Try again, then the in-progress state', async () => {
    mockPost.mockResolvedValue({
      data: {
        ...failedReel,
        processing_status: 'generating',
        can_retry_generation: false,
      },
    });
    renderPage('en');
    expect(
      await screen.findByText('We couldn’t create this reel. Please try again.')
    ).toBeInTheDocument();
    expect(screen.queryByText(/prepayment credits/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith('/reels/reel-failed/ai-retry', {})
    );
    await waitFor(() =>
      expect(screen.getByText('In progress')).toBeInTheDocument()
    );
    expect(
      screen.queryByRole('button', { name: 'Try again' })
    ).not.toBeInTheDocument();
  });

  it('hides Try again and explains when retries are exhausted (FR)', async () => {
    mockGet.mockResolvedValue({
      data: [
        {
          ...failedReel,
          generation_retry_count: 3,
          can_retry_generation: false,
        },
      ],
    });
    renderPage('fr');
    expect(
      await screen.findByText(
        'Nous n’avons pas pu créer cette vidéo, et elle ne peut plus être relancée. Vous pouvez en créer une nouvelle.'
      )
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Réessayer' })
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Supprimer' })
    ).toBeInTheDocument();
    expect(screen.getByText('Échoué')).toBeInTheDocument();
    expect(screen.queryByText('Échoués')).not.toBeInTheDocument();
  });

  it('shows a neutral placeholder when the reel has no thumbnail', async () => {
    renderPage('en');
    expect(
      await screen.findByTestId('reel-thumb-placeholder')
    ).toBeInTheDocument();
    expect(document.querySelector('img')).toBeNull();
  });
});
