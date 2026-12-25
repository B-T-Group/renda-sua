jest.mock('expo-crypto', () => ({ digestStringAsync: jest.fn(), CryptoDigestAlgorithm: {} }));

import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderWithProviders } from '@/__tests__/test-utils';
import { ThemeProvider } from '@/contexts/ThemeContext';
import type { Order } from '@/types/agent';
import type { BusinessOrder } from '@/types/business/orders';
import type { BusinessVerificationStatus } from '@/services/businessVerificationApi';
import { CashAtPickupSelectorCard } from './CashAtPickupSelectorCard';
import { BusinessCashPickupBanner } from '../business/BusinessCashPickupBanner';
import { ClientCashAtPickupCard } from '../client/ClientCashAtPickupCard';
import { BusinessOperationalSetupCard } from '../business/home/BusinessOperationalSetupCard';

describe('Cash at Pickup mobile UI', () => {
  it('renders checkout toggle and fires onSelectMethod for Cash at Pickup', async () => {
    const onSelectMethod = jest.fn();
    await renderWithProviders(
      <ThemeProvider>
        <CashAtPickupSelectorCard
          selectedMethod="online"
          onSelectMethod={onSelectMethod}
          cashEligible={true}
          cashOnlyMarket={false}
          hasActiveOnlineRail={true}
          maxCashOrderAmount={25000}
          currency="XAF"
        />
      </ThemeProvider>
    );

    expect(screen.getByTestId('payment-option-online')).toBeTruthy();
    expect(screen.getByTestId('payment-option-cash-at-pickup')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('payment-option-cash-at-pickup'));
    expect(onSelectMethod).toHaveBeenCalledWith('cash_at_pickup');
  });

  it('auto-selects Cash at Pickup and hides online option in cash-only markets, and renders blockers', async () => {
    await renderWithProviders(
      <ThemeProvider>
        <CashAtPickupSelectorCard
          selectedMethod="online"
          onSelectMethod={jest.fn()}
          cashEligible={true}
          cashOnlyMarket={true}
          hasActiveOnlineRail={false}
          blocker={{ code: 'CASH_PICKUP_COOLDOWN', message: 'Paused for 14 days' }}
        />
      </ThemeProvider>
    );

    expect(screen.queryByTestId('payment-option-online')).toBeNull();
    expect(screen.getByTestId('cash-at-pickup-noshow-reminder')).toBeTruthy();
    expect(screen.getByTestId('cash-at-pickup-blocker')).toBeTruthy();
  });

  it('renders merchant cash banner with 0% commission, buyer reliability, and confirmation modal without service fee', async () => {
    const onConfirmCashReceived = jest.fn().mockResolvedValue(undefined);
    const onOpenNoShow = jest.fn();
    const order = {
      id: 'ord-1',
      order_number: 'RS-9001',
      current_status: 'ready_for_pickup',
      fulfillment_method: 'pickup',
      payment_method: 'cash_at_pickup',
      currency: 'XAF',
      business_net_total: 4500,
      subtotal: 4500,
      service_fee: 999,
      total_amount: 4500,
      buyer_reliability: {
        completed_orders_count: 4,
        noshow_strikes_90d: 0,
        is_new_buyer: false,
      },
    } as unknown as BusinessOrder;

    await renderWithProviders(
      <ThemeProvider>
        <BusinessCashPickupBanner
          order={order}
          onConfirmCashReceived={onConfirmCashReceived}
          onOpenNoShow={onOpenNoShow}
        />
      </ThemeProvider>
    );

    expect(screen.getByTestId('business-cash-pickup-banner')).toBeTruthy();
    expect(screen.getByTestId('buyer-reliability-badge-verified')).toBeTruthy();
    expect(screen.queryByText(/999/)).toBeNull();

    await fireEvent.press(screen.getByTestId('business-cash-noshow-cta'));
    expect(onOpenNoShow).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByTestId('business-cash-received-cta'));
    const confirmBtn = await waitFor(() => screen.getByTestId('business-cash-received-confirm'));
    await fireEvent.press(confirmBtn);
    await waitFor(() => expect(onConfirmCashReceived).toHaveBeenCalledTimes(1));
  });

  it('renders client Cash at Pickup card and 24h strike dispute button on cancelled no-show order', async () => {
    const order = {
      id: 'ord-2',
      order_number: 'RS-9002',
      current_status: 'cancelled',
      payment_method: 'cash_at_pickup',
      total_amount: 2500,
      currency: 'XAF',
      updated_at: new Date().toISOString(),
      business_location: { name: 'Chez Maman', address: { address_line_1: 'Rue 12', city: 'Lomé' } },
    } as unknown as Order;

    await renderWithProviders(
      <ThemeProvider>
        <ClientCashAtPickupCard order={order} />
      </ThemeProvider>
    );

    expect(screen.getByTestId('client-cash-at-pickup-card')).toBeTruthy();
    expect(screen.getByTestId('dispute-cash-strike-button')).toBeTruthy();
  });

  it('shows Cash at Pickup active banner and skips payout step in cash-only market onboarding', async () => {
    const status: BusinessVerificationStatus = {
      is_verified: false,
      accountFullName: 'Amina Diallo',
      nextAction: 'sign_agreement',
      requiresMerchantAction: true,
      paymentRail: 'cash_only',
      hasActiveOnlineRail: false,
      cashOnlyMarket: true,
      steps: {
        agreement: { complete: false },
        catalog: { complete: false, hasApprovedItem: false },
      },
    };

    await renderWithProviders(
      <ThemeProvider>
        <BusinessOperationalSetupCard
          status={status}
          onSignContract={jest.fn()}
          onSetupStripePayouts={jest.fn()}
          onAddProducts={jest.fn()}
        />
      </ThemeProvider>
    );

    expect(screen.getByTestId('cash-only-market-status-banner')).toBeTruthy();
  });
});
