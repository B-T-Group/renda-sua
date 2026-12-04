import { ThemeProvider } from '@mui/material/styles';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import i18n from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import en from '../../../public/locales/en.json';
import fr from '../../../public/locales/fr.json';
import { theme } from '../../theme/theme';
import BusinessDashboard from './BusinessDashboard';

const mockNavigate = jest.fn();
const mockState = {
  focus: 'sell_items' as 'sell_items' | 'rent_items' | 'both',
  needsChoice: false,
  admin: false,
  aggregates: { itemCount: 3, rentalItemCount: 2, salesToday: 25000, ordersToday: 2, totalProductViews: 140 } as Record<
    string,
    number
  >,
  orders: [] as unknown[],
  failedPickups: 0,
  actions: [] as { kind?: string; title: string; count?: number }[],
  verification: null as Record<string, unknown> | null,
  reelsEnabled: false,
};
const mockSaveFocus = jest.fn(async () => undefined);
const mockShare = jest.fn(async () => undefined);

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
      business: { id: 'b1', name: 'Boutique', main_interest: mockState.focus, main_interest_confirmed_at: null },
    },
  }),
}));
jest.mock('../../hooks/useDashboardAggregates', () => ({
  useDashboardAggregates: () => ({ aggregates: mockState.aggregates, loading: false, error: null }),
}));
jest.mock('../../hooks/useBusinessVerification', () => ({
  useBusinessVerification: () => ({ status: mockState.verification, loading: false, refresh: jest.fn() }),
}));
jest.mock('../../hooks/useAiReadyCleanupCards', () => ({
  useAiReadyCleanupCards: () => ({ cards: [] }),
}));
jest.mock('../../hooks/useBusinessDashboardModules', () => ({
  useBusinessDashboardModules: () => ({ hasAdminAccess: mockState.admin }),
}));
jest.mock('../../hooks/useBusinessFocus', () => ({
  useBusinessFocus: () => ({
    focus: mockState.focus,
    needsChoice: mockState.needsChoice,
    saving: false,
    userId: 'u1',
    saveFocus: mockSaveFocus,
  }),
}));
jest.mock('../../hooks/useBusinessHomeOrders', () => ({
  useBusinessHomeOrders: () => ({ orders: mockState.orders, loading: false }),
}));
jest.mock('../../hooks/usePendingFailedPickupsCount', () => ({
  usePendingFailedPickupsCount: () => ({
    count: mockState.failedPickups,
    refresh: jest.fn(),
  }),
}));
jest.mock('../../hooks/useBusinessDashboardActions', () => ({
  useBusinessDashboardActions: () => ({
    items: mockState.actions,
    refresh: jest.fn(),
  }),
}));
jest.mock('../../hooks/useClientFlags', () => ({
  useClientFlags: () => ({
    flags: { reels_enabled: mockState.reelsEnabled },
    loaded: true,
  }),
}));
jest.mock('../business/BusinessDashboardRentalRequests', () => ({
  BusinessDashboardRentalRequests: ({ homeBlock }: { homeBlock?: boolean }) =>
    homeBlock ? <div data-testid="home-requests-block" /> : null,
}));
jest.mock('../../hooks/useShareBusinessStore', () => ({
  useShareBusinessStore: () => mockShare,
}));
jest.mock('../business/MerchantStatusChip', () => ({ MerchantStatusChip: () => null }));
jest.mock('../business/BusinessGoLiveCelebration', () => ({ BusinessGoLiveCelebration: () => null }));
jest.mock('../seo/SEOHead', () => () => null);

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    lng: 'en',
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
    resources: { en: { translation: en }, fr: { translation: fr } },
  });
}

function renderHome() {
  return render(
    <ThemeProvider theme={theme}>
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <BusinessDashboard />
        </MemoryRouter>
      </I18nextProvider>
    </ThemeProvider>
  );
}

describe('business Home', () => {
  beforeEach(async () => {
    mockNavigate.mockReset();
    mockState.focus = 'sell_items';
    mockState.needsChoice = false;
    mockState.admin = false;
    mockState.aggregates = { itemCount: 3, rentalItemCount: 2, salesToday: 25000, ordersToday: 2, totalProductViews: 140 };
    mockState.failedPickups = 0;
    mockState.actions = [];
    mockState.verification = null;
    mockState.reelsEnabled = false;
    mockShare.mockReset();
    window.localStorage.clear();
    await i18n.changeLanguage('en');
  });
  afterEach(() => cleanup());

  it('sell: four blocks, FCFA after the amount, no admin button for non-admins', () => {
    renderHome();
    expect(screen.getByTestId('home-sell-tab')).toBeInTheDocument();
    expect(screen.getByTestId('home-orders-empty')).toBeInTheDocument();
    expect(screen.getByTestId('home-add-item')).toBeInTheDocument();
    expect(screen.getByTestId('home-today-block').textContent).toContain('25\u00a0000\u00a0FCFA');
    expect(screen.queryByTestId('home-promo-chip')).not.toBeInTheDocument();
    expect(screen.getByTestId('home-share-store')).toBeInTheDocument();
    expect(screen.queryByTestId('home-admin-button')).not.toBeInTheDocument();
    expect(screen.queryByTestId('home-both-segment')).not.toBeInTheDocument();
  });

  it('admin: one header button to the existing admin page', () => {
    mockState.admin = true;
    renderHome();
    fireEvent.click(screen.getByTestId('home-admin-button'));
    expect(mockNavigate).toHaveBeenCalledWith('/business/dashboard/admin');
  });

  it('rent: requests block and hand-overs, no orders block', () => {
    mockState.focus = 'rent_items';
    renderHome();
    expect(screen.getByTestId('home-rent-tab')).toBeInTheDocument();
    expect(screen.getByTestId('home-requests-block')).toBeInTheDocument();
    expect(screen.getByTestId('home-handovers-block')).toBeInTheDocument();
    expect(screen.queryByTestId('home-orders-empty')).not.toBeInTheDocument();
  });

  it('both: Sell | Rent tabs keep both views mounted', () => {
    mockState.focus = 'both';
    renderHome();
    expect(screen.getByTestId('home-sell-tab')).toBeInTheDocument();
    expect(screen.getByTestId('home-rent-tab-hidden')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('home-both-tab-rent'));
    expect(screen.getByTestId('home-sell-tab-hidden')).toBeInTheDocument();
    expect(screen.getByTestId('home-rent-tab')).toBeInTheDocument();
  });

  it('empty catalog shows the first-listing hero', () => {
    mockState.aggregates = { itemCount: 0, rentalItemCount: 0 };
    renderHome();
    expect(screen.getByTestId('home-first-item')).toBeInTheDocument();
    expect(screen.queryByTestId('home-add-item')).not.toBeInTheDocument();
  });

  it('asks once, pre-selecting Both for a business with items and rentals, then shows the tutorial', async () => {
    mockState.needsChoice = true;
    renderHome();
    expect(screen.getByTestId('business-focus-choice')).toBeInTheDocument();
    expect(screen.getByTestId('business-focus-choice-both').querySelector('[aria-checked="true"]')).not.toBeNull();
    fireEvent.click(screen.getByTestId('business-focus-choice-continue'));
    expect(await screen.findByTestId('business-tutorial-sellAdd')).toBeInTheDocument();
    expect(mockSaveFocus).toHaveBeenCalledWith('both');
  });

  it('French copy', async () => {
    await i18n.changeLanguage('fr');
    renderHome();
    expect(screen.getByText('Accueil')).toBeInTheDocument();
    expect(screen.getByText('Changer l’activité de mon commerce')).toBeInTheDocument();
  });

  it('hides cash & delivery exceptions when counts are zero', () => {
    renderHome();
    expect(screen.queryByTestId('home-exceptions')).not.toBeInTheDocument();
    expect(screen.queryByTestId('home-exception-failedPickups')).not.toBeInTheDocument();
  });

  it('shows failed pickups on Home only when there is at least one', () => {
    mockState.failedPickups = 2;
    renderHome();
    expect(screen.getByTestId('home-exceptions')).toBeInTheDocument();
    expect(screen.getByTestId('home-exception-failedPickups')).toBeInTheDocument();
    expect(screen.getByText('Failed pickups')).toBeInTheDocument();
  });

  it('shows preview store and reels on Home when the merchant has live reels', () => {
    mockState.reelsEnabled = true;
    mockState.aggregates = {
      ...mockState.aggregates,
      approvedReelCount: 3,
      reelViewCount: 0,
      reelLikeCount: 0,
    };
    renderHome();
    expect(screen.getByTestId('home-preview-store')).toBeInTheDocument();
    expect(screen.getByTestId('home-reels-performance')).toBeInTheDocument();
    expect(screen.getByText('Your reels are being watched')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'My reels' }));
    expect(mockNavigate).toHaveBeenCalledWith('/business/reels/mine');
  });

  it.each(['sell_items', 'rent_items', 'both'] as const)(
    'shows one needs-you card, the named one, for %s',
    (focus) => {
      mockState.focus = focus;
      mockState.actions = [{ kind: 'item_rejected', title: 'Items rejected', count: 1 }];
      renderHome();
      expect(screen.getAllByText(/things? needs? you/i)).toHaveLength(1);
      expect(screen.getAllByTestId('home-attention-actions')).toHaveLength(1);
      expect(screen.getByTestId('home-attention-actions').textContent).toContain('Items rejected');
      expect(screen.queryByText('Open your to-do list to see what’s waiting.')).not.toBeInTheDocument();
    }
  );

  it('names the top to-dos and tips and sends See to the to-do list', () => {
    mockState.actions = [
      { kind: 'item_rejected', title: 'Items rejected', count: 1 },
      { kind: 'location_transfer_pending', title: 'Location transfer to review', count: 1 },
    ];
    renderHome();
    const card = screen.getByTestId('home-attention-actions');
    expect(card.textContent).toContain('Items rejected');
    expect(card.textContent).toContain('Location transfer to review');
    fireEvent.click(card);
    expect(mockNavigate).toHaveBeenCalledWith('/business/dashboard/todo');
  });

  it('leaves orders and cash to their own blocks instead of repeating them in the to-do card', () => {
    mockState.actions = [
      { kind: 'orders_pending', title: 'Pending orders', count: 2 },
      { kind: 'cash_reconciliation', title: 'Cash to reconcile', count: 1 },
    ];
    renderHome();
    expect(screen.queryByText('Pending orders')).not.toBeInTheDocument();
    expect(screen.queryByText('Cash to reconcile')).not.toBeInTheDocument();
  });

  it('shows listings waiting for approval as a quiet status, not a to-do', () => {
    mockState.aggregates = { ...mockState.aggregates, pendingItemCount: 2 };
    renderHome();
    expect(screen.getByTestId('home-pending-status').textContent).toContain('2 items waiting for approval');
    expect(screen.queryByTestId('home-attention-catalog')).not.toBeInTheDocument();
  });

  it('shows the free-orders promo as a small chip', () => {
    mockState.verification = { steps: {}, launchPromo: { status: 'claimed', ordersRemaining: 3 } };
    renderHome();
    expect(screen.getByTestId('home-promo-chip').textContent).toContain('3 free orders left');
  });

  it('shares the store from the persistent button', () => {
    renderHome();
    fireEvent.click(screen.getByTestId('home-share-store'));
    expect(mockShare).toHaveBeenCalledTimes(1);
  });

  it('shows a celebration once, then never again', () => {
    mockState.aggregates = { ...mockState.aggregates, ordersTotal: 1, totalProductViews: 0 };
    const first = renderHome();
    expect(screen.getByTestId('home-celebration').textContent).toContain('Your first order!');
    first.unmount();
    renderHome();
    expect(screen.queryByTestId('home-celebration')).not.toBeInTheDocument();
  });

  it('links to the More page from the header', () => {
    renderHome();
    fireEvent.click(screen.getByTestId('home-more-link'));
    expect(mockNavigate).toHaveBeenCalledWith('/business/dashboard/more');
  });
});
