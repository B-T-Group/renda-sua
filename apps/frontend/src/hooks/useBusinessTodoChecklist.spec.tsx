import { ThemeProvider } from '@mui/material/styles';
import { cleanup, render, renderHook, screen } from '@testing-library/react';
import i18n from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import en from '../../public/locales/en.json';
import { theme } from '../theme/theme';
import { BusinessHomeTodoCard } from '../components/business/home/BusinessHomeExtras';
import { useBusinessTodoChecklist, type BusinessTodoChecklistInput } from './useBusinessTodoChecklist';

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    lng: 'en',
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
    resources: { en: { translation: en } },
  });
}

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <ThemeProvider theme={theme}>
    <I18nextProvider i18n={i18n}>
      <MemoryRouter>{children}</MemoryRouter>
    </I18nextProvider>
  </ThemeProvider>
);

const baseInput = (over: Partial<BusinessTodoChecklistInput> = {}): BusinessTodoChecklistInput => ({
  userId: 'u1',
  businessId: 'b1',
  setupMode: false,
  aggregates: {
    itemCount: 12,
    approvedItemCount: 12,
    rentalItemCount: 0,
    totalProductViews: 400,
    ordersTotal: 3,
    tipsRemindersEnabled: false,
  } as unknown as BusinessTodoChecklistInput['aggregates'],
  mainInterest: 'sell_items',
  hasAnyItem: true,
  verificationStatus: { steps: {}, paymentRail: 'stripe', can_accept_orders: true } as unknown as BusinessTodoChecklistInput['verificationStatus'],
  showIdReview: false,
  showMmPhoneConfirm: false,
  actionItems: [],
  aiReadyCardCount: 0,
  aiTokens: 0,
  onShare: jest.fn(),
  ...over,
});

// Regression: #1305 removed the launch-promo row but left "promoRow" in the progress
// calculation, which crashed the business Home To-do card with a ReferenceError.
describe('useBusinessTodoChecklist', () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => cleanup());

  it('builds the checklist for a verified business with nothing left to do', () => {
    const { result } = renderHook(() => useBusinessTodoChecklist(baseInput()), { wrapper });
    expect(result.current.rows).toEqual([]);
    expect(result.current.progress.left).toBe(0);
  });

  it('counts open work rows and the AI-ready row in progress', () => {
    const { result } = renderHook(
      () =>
        useBusinessTodoChecklist(
          baseInput({ actionItems: [{ kind: 'item_rejected', title: 'Items rejected', count: 2 }], aiReadyCardCount: 1 })
        ),
      { wrapper }
    );
    expect(result.current.rows.map((r) => r.kind)).toEqual(['item_rejected']);
    expect(result.current.progress.left).toBe(2);
  });

  it('counts a missing first listing and verification in progress', () => {
    const { result } = renderHook(
      () =>
        useBusinessTodoChecklist(
          baseInput({
            hasAnyItem: false,
            verificationStatus: { steps: {}, paymentRail: 'stripe', can_accept_orders: false, nextAction: 'upload_id' } as unknown as BusinessTodoChecklistInput['verificationStatus'],
          })
        ),
      { wrapper }
    );
    const kinds = result.current.rows.map((r) => r.kind);
    expect(kinds).toContain('todo_first_listing');
    expect(result.current.progress.left).toBe(kinds.length);
  });

  it('renders the business Home To-do card without crashing', () => {
    render(
      <BusinessHomeTodoCard
        input={baseInput({ actionItems: [{ kind: 'item_rejected', title: 'Items rejected', count: 2 }] })}
        onClick={jest.fn()}
      />,
      { wrapper }
    );
    expect(screen.getByText(/Items rejected/)).toBeInTheDocument();
  });

  it('renders nothing on Home when the checklist is empty', () => {
    const { container } = render(<BusinessHomeTodoCard input={baseInput()} onClick={jest.fn()} />, { wrapper });
    expect(container.childElementCount).toBe(0);
  });
});
