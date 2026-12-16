import { ThemeProvider } from '@mui/material/styles';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import i18n from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import en from '../../../public/locales/en.json';
import fr from '../../../public/locales/fr.json';
import { theme } from '../../theme/theme';
import BusinessDashboardTodoPage from './BusinessDashboardTodoPage';

const mockNavigate = jest.fn();
const mockShare = jest.fn(async () => undefined);
const mockState = {
  aggregates: {
    itemCount: 12,
    approvedItemCount: 12,
    rentalItemCount: 0,
    totalProductViews: 4,
    ordersTotal: 3,
  } as Record<string, unknown>,
  actions: [] as { kind?: string; title: string; count?: number }[],
  verification: { steps: {}, paymentRail: 'stripe', can_accept_orders: true } as Record<string, unknown> | null,
};

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockNavigate,
}));
jest.mock('../../contexts/UserProfileContext', () => ({
  useUserProfileContext: () => ({
    loading: false,
    profile: {
      id: 'u1',
      currency: 'XAF',
      business: { id: 'b1', name: 'Boutique', main_interest: 'sell_items', ai_tokens: 5 },
    },
  }),
}));
jest.mock('../../hooks/useDashboardAggregates', () => ({
  useDashboardAggregates: () => ({ aggregates: mockState.aggregates, loading: false, error: null }),
}));
jest.mock('../../hooks/useBusinessVerification', () => ({
  useBusinessVerification: () => ({ status: mockState.verification, loading: false, refresh: jest.fn() }),
}));
jest.mock('../../hooks/useBusinessDashboardActions', () => ({
  useBusinessDashboardActions: () => ({ items: mockState.actions, refresh: jest.fn() }),
}));
jest.mock('../../hooks/useAiReadyCleanupCards', () => ({
  useAiReadyCleanupCards: () => ({ cards: [] }),
}));
jest.mock('../../hooks/useApiClient', () => ({ useApiClient: () => ({ post: jest.fn() }) }));
jest.mock('../../hooks/useImageEnhancements', () => ({
  useImageEnhancements: () => ({ hydrateActivity: jest.fn() }),
}));
jest.mock('../../hooks/useLocationTransfers', () => ({
  useLocationTransfers: () => ({ incoming: [], fetchPending: jest.fn() }),
}));
jest.mock('../../hooks/useShareBusinessStore', () => ({ useShareBusinessStore: () => mockShare }));
jest.mock('../seo/SEOHead', () => () => null);
jest.mock('../business/AiReadyCleanupCards', () => () => null);

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    lng: 'en',
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
    resources: { en: { translation: en }, fr: { translation: fr } },
  });
}

const renderPage = () =>
  render(
    <ThemeProvider theme={theme}>
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <BusinessDashboardTodoPage />
        </MemoryRouter>
      </I18nextProvider>
    </ThemeProvider>
  );

describe('business To-do page', () => {
  beforeEach(async () => {
    mockNavigate.mockReset();
    mockShare.mockReset();
    mockState.actions = [];
    mockState.verification = { steps: {}, paymentRail: 'stripe', can_accept_orders: true };
    mockState.aggregates = { itemCount: 12, approvedItemCount: 12, rentalItemCount: 0, totalProductViews: 4, ordersTotal: 3 };
    window.localStorage.clear();
    await i18n.changeLanguage('en');
  });
  afterEach(() => cleanup());

  it('lists only what needs the merchant, with progress, and leaves out the old clutter', () => {
    mockState.actions = [
      { kind: 'item_rejected', title: 'Items rejected', count: 2 },
      { kind: 'orders_pending', title: 'Pending orders', count: 3 },
    ];
    renderPage();
    expect(screen.getByTestId('todo-row-item_rejected')).toBeInTheDocument();
    expect(screen.getByTestId('todo-progress')).toBeInTheDocument();
    expect(screen.queryByTestId('todo-row-orders_pending')).not.toBeInTheDocument();
    expect(screen.queryByText('Pending orders')).not.toBeInTheDocument();
    expect(screen.queryByTestId('store-reach-card')).not.toBeInTheDocument();
    expect(screen.queryByText('Catalog health')).not.toBeInTheDocument();
  });

  it('shows a dismissible tip, and a dismissed tip stays away', () => {
    const view = renderPage();
    const tips = screen.queryAllByTestId(/^todo-tip-(?!dismiss|cta)/);
    expect(tips.length).toBeGreaterThan(0);
    const dismiss = screen.getAllByTestId(/^todo-tip-dismiss-/)[0];
    const id = (dismiss.getAttribute('data-testid') ?? '').replace('todo-tip-dismiss-', '');
    fireEvent.click(dismiss);
    expect(screen.queryByTestId(`todo-tip-${id}`)).not.toBeInTheDocument();
    view.unmount();
    renderPage();
    expect(screen.queryByTestId(`todo-tip-${id}`)).not.toBeInTheDocument();
  });

  it('says you are caught up when nothing is left', () => {
    mockState.aggregates = { itemCount: 12, approvedItemCount: 12, rentalItemCount: 0, totalProductViews: 400, ordersTotal: 3, tipsRemindersEnabled: false };
    renderPage();
    expect(screen.getByTestId('todo-empty')).toBeInTheDocument();
    expect(screen.queryByTestId('todo-progress')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /back to home/i }));
    expect(mockNavigate).toHaveBeenCalledWith('/dashboard');
  });

  it('uses the French section name', async () => {
    mockState.actions = [{ kind: 'item_rejected', title: 'Articles refusés', count: 2 }];
    await i18n.changeLanguage('fr');
    renderPage();
    expect(screen.getByText('À traiter')).toBeInTheDocument();
  });
});
