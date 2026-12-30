import { ThemeProvider } from '@mui/material/styles';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import i18n from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import en from '../../../public/locales/en.json';
import fr from '../../../public/locales/fr.json';
import { theme } from '../../theme/theme';
import { LoadingProvider } from '../../contexts/LoadingContext';
import BusinessDashboard from './BusinessDashboard';

const mockNavigate = jest.fn();
const mockState = {
  focus: 'sell_items' as 'sell_items' | 'rent_items' | 'both',
  needsChoice: false,
  admin: false,
  aggregates: { itemCount: 3, rentalItemCount: 2, salesToday: 25000, ordersToday: 2, salesLast7d: 25000, ordersLast7d: 2, productViews7d: 140, totalProductViews: 140 } as Record<
    string,
    number
  > | null,
  aggregatesLoaded: true,
  verificationLoaded: true,
  actionsLoaded: true,
  aiReadyLoaded: true,
  orders: [] as unknown[],
  failedPickups: 0,
  actions: [] as { kind?: string; title: string; count?: number }[],
  verification: null as Record<string, unknown> | null,
  reelsEnabled: false,
  setupComplete: undefined as boolean | undefined,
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
      business: {
        id: 'b1',
        name: 'Boutique',
        main_interest: mockState.focus,
        main_interest_confirmed_at: null,
        setup_complete: mockState.setupComplete,
      },
    },
  }),
}));
jest.mock('../../hooks/useDashboardAggregates', () => ({
  useDashboardAggregates: () => ({
    aggregates: mockState.aggregates,
    loading: false,
    loaded: mockState.aggregatesLoaded,
    error: null,
  }),
}));
jest.mock('../../hooks/useBusinessVerification', () => ({
  useBusinessVerification: () => ({
    status: mockState.verification,
    loading: false,
    loaded: mockState.verificationLoaded,
    refresh: jest.fn(),
  }),
}));
jest.mock('../../hooks/useAiReadyCleanupCards', () => ({
  useAiReadyCleanupCards: () => ({ cards: [], loaded: mockState.aiReadyLoaded }),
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
    loaded: mockState.actionsLoaded,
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
jest.mock('../business/MerchantStatusChip', () => ({ MerchantStatusChip: () => <span data-testid="home-status-chip" /> }));
jest.mock('../business/home/BusinessGoLiveCard', () => ({ BusinessGoLiveCard: () => null }));
jest.mock('../seo/SEOHead', () => () => null);
jest.mock('../business/BusinessStoreQrCard', () => ({ BusinessStoreQrCard: () => <div data-testid="home-store-qr" /> }));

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
          <LoadingProvider>
            <BusinessDashboard />
          </LoadingProvider>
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
    mockState.aggregates = { itemCount: 3, rentalItemCount: 2, salesToday: 25000, ordersToday: 2, salesLast7d: 25000, ordersLast7d: 2, productViews7d: 140, totalProductViews: 140 };
    mockState.failedPickups = 0;
    mockState.orders = [];
    mockState.actions = [];
    mockState.verification = null;
    mockState.aggregatesLoaded = true;
    mockState.verificationLoaded = true;
    mockState.actionsLoaded = true;
    mockState.aiReadyLoaded = true;
    mockState.reelsEnabled = false;
    mockShare.mockReset();
    window.localStorage.clear();
    await i18n.changeLanguage('en');
  });
  afterEach(() => cleanup());

  it('first load: one skeleton in the shape of the blocks, then the content with its banners, in place', () => {
    mockState.aggregates = null;
    mockState.aggregatesLoaded = false;
    mockState.verificationLoaded = false;
    mockState.actionsLoaded = false;
    mockState.aiReadyLoaded = false;
    const { rerender } = renderHome();
    // A fresh element each time: React skips a rerender of the same element.
    const ui = () => (
      <ThemeProvider theme={theme}>
        <I18nextProvider i18n={i18n}>
          <MemoryRouter>
            <LoadingProvider>
              <BusinessDashboard />
            </LoadingProvider>
          </MemoryRouter>
        </I18nextProvider>
      </ThemeProvider>
    );
    expect(screen.getByTestId('home-sell-loading')).toBeInTheDocument();
    expect(screen.getByTestId('home-status-chip-loading')).toBeInTheDocument();
    expect(screen.queryByTestId('home-orders-empty')).not.toBeInTheDocument();
    expect(screen.queryByTestId('home-add-item')).not.toBeInTheDocument();

    // Core data is in but the to-do items and status are not: still the skeleton.
    mockState.aggregates = { itemCount: 3, rentalItemCount: 2, salesToday: 25000, ordersToday: 2, salesLast7d: 25000, ordersLast7d: 2, productViews7d: 140, totalProductViews: 140 };
    mockState.aggregatesLoaded = true;
    rerender(ui());
    expect(screen.getByTestId('home-sell-loading')).toBeInTheDocument();

    mockState.verificationLoaded = true;
    mockState.actionsLoaded = true;
    mockState.aiReadyLoaded = true;
    rerender(ui());
    expect(screen.queryByTestId('home-sell-loading')).not.toBeInTheDocument();
    expect(screen.queryByTestId('home-status-chip-loading')).not.toBeInTheDocument();
    expect(screen.getByTestId('home-orders-empty')).toBeInTheDocument();
    expect(screen.getByTestId('home-add-item')).toBeInTheDocument();
  });

  it('sell: four blocks, FCFA after the amount, no admin button for non-admins', () => {
    renderHome();
    expect(screen.getByTestId('home-sell-tab')).toBeInTheDocument();
    expect(screen.getByTestId('home-orders-empty')).toBeInTheDocument();
    expect(screen.getByTestId('home-add-item')).toBeInTheDocument();
    expect(screen.getByTestId('home-today-block').textContent).toContain('25,000\u00a0FCFA');
    expect(screen.queryByTestId('home-promo-chip')).not.toBeInTheDocument();
    expect(screen.getByTestId('home-store-qr')).toBeInTheDocument();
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
    expect(screen.getByText('Changer l’activité')).toBeInTheDocument();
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

  it('shows the store QR card in place of the plain share link', () => {
    renderHome();
    expect(screen.getByTestId('home-store-qr')).toBeInTheDocument();
    expect(screen.queryByTestId('home-share-store')).not.toBeInTheDocument();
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

  it('shows Needs you as cards, oldest first, then In progress as plain rows', () => {
    const base = { currency: 'XAF', total_amount: 8500, fulfillment_method: 'pickup' };
    mockState.orders = [
      { ...base, id: 'p2', order_number: '1042', current_status: 'out_for_delivery', fulfillment_method: 'delivery', created_at: '2026-12-04T14:00:00Z' },
      {
        ...base,
        id: 'n2',
        order_number: '1038',
        current_status: 'pending',
        fulfillment_method: 'delivery',
        created_at: '2026-12-04T12:00:00Z',
        special_instructions: 'Call before you arrive',
        delivery_address: { address_line_2: 'Bonanjo', city: 'Douala' },
        order_items: [
          { id: 'l1', item_name: 'Pagne wax', quantity: 2, unit_price: 4250, total_price: 8500, item: { item_images: [{ image_url: 'https://cdn.example/pagne.jpg', image_type: 'main', display_order: 1 }] } },
          { id: 'l2', item_name: 'Sandals', quantity: 1, unit_price: 1, total_price: 1 },
        ],
      },
      { ...base, id: 'n1', order_number: '1036', current_status: 'refund_requested', created_at: '2026-12-04T09:00:00Z' },
      { ...base, id: 'n3', order_number: '1030', current_status: 'delivered', reconciliation_status: 'pending_manual_reconciliation', created_at: '2026-12-03T09:00:00Z' },
      { ...base, id: 'gone', order_number: '1001', current_status: 'refund_approved_full', created_at: '2026-12-01T09:00:00Z' },
    ];
    renderHome();
    const needs = screen.getByTestId('home-orders-needs-you');
    const ids = Array.from(needs.querySelectorAll('[data-testid^="home-needs-card-"]')).map((el) =>
      el.getAttribute('data-testid')
    );
    expect(ids).toEqual(['home-needs-card-n3', 'home-needs-card-n1', 'home-needs-card-n2']);
    expect(screen.getByTestId('home-needs-indicator').textContent).toBe('1 of 3');
    expect(needs.textContent).toContain('Reconcile cash');
    expect(needs.textContent).toContain('Manage refund');
    expect(needs.textContent).toContain('Review & accept');
    const card = screen.getByTestId('home-needs-card-n2');
    expect(card.textContent).toContain('Pagne wax');
    expect(card.textContent).toContain('Qty 2 · +1 more item');
    expect(card.textContent).toContain('Delivery · Bonanjo, Douala');
    expect(card.textContent).toContain('“Call before you arrive”');
    // No subtotal in this fixture: the items amount is the sum of the lines (8,500 + 1).
    expect(card.textContent).toContain('8,501\u00a0FCFA');
    expect(screen.getByTestId('home-needs-image-n2').getAttribute('src')).toBe('https://cdn.example/pagne.jpg');
    const progress = screen.getByTestId('home-orders-in-progress');
    expect(progress.textContent).toContain('Order #1042 · Delivery');
    expect(progress.textContent).toContain('With agent, on the way');
    expect(progress.querySelector('[data-testid^="home-order-cta-"]')).toBeNull();
    expect(screen.queryByTestId('home-needs-card-gone')).not.toBeInTheDocument();
    expect(screen.getByTestId('home-orders-handle').textContent).toContain('See all (4)');
    fireEvent.click(screen.getByTestId('home-orders-handle'));
    expect(mockNavigate).toHaveBeenCalledWith('/orders');
    fireEvent.click(screen.getByTestId('home-order-cta-n2'));
    expect(mockNavigate).toHaveBeenCalledWith('/orders/n2');
    fireEvent.click(screen.getAllByTestId('home-order-open-n1')[0]);
    expect(mockNavigate).toHaveBeenCalledWith('/orders/n1');
  });

  it('caps the compact In progress list at three', () => {
    const base = { currency: 'XAF', total_amount: 1000, fulfillment_method: 'delivery' };
    mockState.orders = [
      ...[1, 2].map((n) => ({ ...base, id: `n${n}`, order_number: `10${n}`, current_status: 'pending', created_at: `2026-12-04T0${n}:00:00Z` })),
      ...[1, 2, 3, 4].map((n) => ({ ...base, id: `p${n}`, order_number: `20${n}`, current_status: 'out_for_delivery', created_at: `2026-12-04T0${n}:30:00Z` })),
    ];
    renderHome();
    expect(screen.getByTestId('home-orders-needs-you').querySelectorAll('[data-testid^="home-needs-card-"]')).toHaveLength(2);
    expect(screen.getByTestId('home-orders-in-progress').querySelectorAll('[data-testid^="home-order-row-"]')).toHaveLength(3);
    expect(screen.getByTestId('home-orders-handle').textContent).toContain('See all (6)');
  });

  it('French cards use Commande n°, 11 h 20 and FCFA after the amount', async () => {
    await i18n.changeLanguage('fr');
    mockState.orders = [
      { id: 'a', order_number: '1036', current_status: 'pending', fulfillment_method: 'pickup', currency: 'XAF', total_amount: 8500, created_at: new Date(2026, 11, 4, 11, 20).toISOString(), promised_fulfill_by: new Date(2026, 11, 4, 15, 30).toISOString(), order_items: [{ id: 'l', item_name: 'Pagne wax', quantity: 1, unit_price: 8500, total_price: 8500 }] },
    ];
    renderHome();
    const card = screen.getByTestId('home-needs-card-a');
    expect(card.textContent).toContain('Commande n°\u00a01036');
    expect(card.textContent).toContain('Retrait');
    expect(card.textContent).toContain('À traiter avant 15\u00a0h\u00a030');
    expect(card.textContent).toContain('8\u00a0500\u00a0FCFA');
    expect(screen.getByText('Vous devez agir')).toBeInTheDocument();
    expect(screen.getByText('Examiner et accepter')).toBeInTheDocument();
  });

  it('keeps one column below md and moves side cards into a second column from md', () => {
    mockState.reelsEnabled = true;
    mockState.aggregates = { ...mockState.aggregates, approvedReelCount: 1, reelViewCount: 0, reelLikeCount: 0 };
    const { unmount } = renderHome();
    expect(screen.queryByTestId('home-two-column')).not.toBeInTheDocument();
    unmount();
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query.includes('min-width'),
      media: query,
      onchange: null,
      addListener: jest.fn(),
      removeListener: jest.fn(),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      dispatchEvent: jest.fn(),
    })) as unknown as typeof window.matchMedia;
    try {
      renderHome();
      expect(screen.getByTestId('home-two-column')).toBeInTheDocument();
      const side = screen.getByTestId('home-side-column');
      expect(side.querySelector('[data-testid="home-today-block"]')).not.toBeNull();
      expect(side.querySelector('[data-testid="home-reels-performance"]')).not.toBeNull();
      expect(side.querySelector('[data-testid="home-preview-store"]')).not.toBeNull();
      expect(side.querySelector('[data-testid="home-add-item"]')).not.toBeNull();
      expect(screen.getByTestId('home-orders-empty').closest('[data-testid="home-side-column"]')).toBeNull();
    } finally {
      window.matchMedia = original;
    }
  });

  it('skips the setup-card skeleton and reveals Home immediately when business.setup_complete is true', () => {
    mockState.setupComplete = true;
    mockState.verificationLoaded = false;
    mockState.verification = null;
    try {
      renderHome();
      expect(screen.queryByTestId('business-operational-setup-card-skeleton')).not.toBeInTheDocument();
      expect(screen.queryByTestId('business-operational-setup-card')).not.toBeInTheDocument();
      expect(screen.getByTestId('home-today-block')).toBeInTheDocument();
    } finally {
      mockState.setupComplete = undefined;
      mockState.verificationLoaded = true;
    }
  });
});
