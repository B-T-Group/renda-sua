import React, { useState } from 'react';
import { Text } from 'react-native';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { renderWithProviders } from '@/__tests__/test-utils';
import { ThemeProvider } from '@/contexts/ThemeContext';
import i18n from '@/i18n';
import type { CheckoutPaymentMethod } from '@/types/checkout';
import {
  checkoutSubmitLabel,
  resolveMobileMoneyDeliveryChoice,
  type CheckoutTiming,
  type MobileMoneyDeliveryTiming,
} from '@/utils/checkoutPaymentChoices';
import type { CreateOrderPayload } from '@/types/clientOrder';
import { useCheckoutOrchestrator } from '@/hooks/useCheckoutOrchestrator';

import { useTranslation } from 'react-i18next';
import { PlaceOrderSummaryCard } from '../browse/PlaceOrderSummaryCard';
import { CashAtDeliveryOptionCard } from './CashAtDeliveryOptionCard';
import { CashAtPickupSelectorCard } from './CashAtPickupSelectorCard';

function HarnessCashCard() {
  const { t } = useTranslation();
  return (
    <>
      <CashAtDeliveryOptionCard
        value="online"
        onChange={jest.fn()}
        eligible
        onlineMethod="STRIPE"
        mobileMoneyChoice={{
          payTiming: 'pay_now',
          canChooseTiming: true,
          payAfterConfirm: false,
        }}
      />
      <Text testID="cta">
        {checkoutSubmitLabel({
          t,
          isStripeRail: true,
          isCash: false,
          payTiming: 'pay_now',
          payAfterConfirm: false,
        })}
      </Text>
    </>
  );
}

const mockCreateOrder = jest.fn();
const mockStripe = jest.fn();

jest.mock('@/services/agentApi', () => ({
  agentApi: {
    orders: { createOrder: (...args: unknown[]) => mockCreateOrder(...args) },
  },
}));
jest.mock('@/hooks/useOrderStripePayment', () => ({
  useOrderStripePayment: () => ({ pay: mockStripe }),
}));

jest.mock('@/components/common/BottomSheet', () => {
  const React = require('react');
  const { View, TextInput } = require('react-native');
  return {
    BottomSheet: ({
      visible,
      children,
    }: {
      visible?: boolean;
      children?: React.ReactNode;
    }) => (visible ? React.createElement(View, null, children) : null),
    BottomSheetTextInput: TextInput,
  };
});

afterAll(async () => {
  await i18n.changeLanguage('en');
});

function Harness(props: {
  rail?: 'MOBILE_MONEY' | 'STRIPE';
  cash?: boolean;
  payNowEnabled?: boolean;
  hasDeposit?: boolean;
}) {
  const { t } = useTranslation();
  const rail = props.rail ?? 'MOBILE_MONEY';
  const [method, setMethod] = useState<CheckoutPaymentMethod>('online');
  const [timing, setTiming] = useState<CheckoutTiming>('pay_now');
  return (
    <>
      <CashAtDeliveryOptionCard
        value={method}
        onChange={setMethod}
        eligible={props.cash !== false && rail === 'MOBILE_MONEY'}
        onlineMethod={rail}
        mobileMoneyChoice={resolveMobileMoneyDeliveryChoice({
          checkoutMethod: rail,
          isDiaspora: false,
          payTiming: timing,
          payAtDeliveryAllowed: rail === 'MOBILE_MONEY',
          payNowEnabled: props.payNowEnabled !== false,
          payAfterConfirm: false,
          hasDeposit: props.hasDeposit,
        })}
        onSelectMobileMoneyTiming={(next: MobileMoneyDeliveryTiming) =>
          setTiming(next)
        }
      />
      <Text testID="selection">
        {method}:{timing}
      </Text>
      <Text testID="cta">
        {checkoutSubmitLabel({
          t,
          isStripeRail: rail === 'STRIPE',
          isCash: method === 'cash_at_delivery',
          payTiming: timing,
          payAfterConfirm: false,
        })}
      </Text>
    </>
  );
}

async function mount(element: React.ReactElement) {
  await renderWithProviders(<ThemeProvider>{element}</ThemeProvider>);
}

function checked() {
  return screen
    .getAllByRole('radio')
    .filter((r) => r.props.accessibilityState?.checked)
    .map((r) => r.props.testID);
}

describe('unified Mobile Money payment choices', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await act(async () => {
      await i18n.changeLanguage('fr');
    });
  });

  it('shows one exclusive list and updates the submit button for each card', async () => {
    await mount(<Harness />);
    expect(screen.getAllByText('Mode de paiement')).toHaveLength(1);
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    expect(screen.getByText('Payer maintenant par Mobile Money')).toBeTruthy();
    expect(
      screen.getByText('Payez dans l’application avant la livraison')
    ).toBeTruthy();
    expect(
      screen.queryByText('Payer par Mobile Money à la livraison')
    ).toBeNull();
    expect(screen.queryByText('Espèces à la livraison')).toBeNull();
    expect(screen.getByText('Paiement à la livraison')).toBeTruthy();
    expect(
      screen.getByText(
        'Payez le livreur en espèces ou par Mobile Money à la livraison.'
      )
    ).toBeTruthy();
    expect(checked()).toEqual(['payment-option-online-delivery']);
    expect(screen.getByTestId('cta')).toHaveTextContent('Payer avec MoMo');

    await fireEvent.press(
      screen.getByTestId('payment-option-cash-at-delivery')
    );
    expect(checked()).toEqual(['payment-option-cash-at-delivery']);
    expect(screen.getByTestId('selection')).toHaveTextContent(
      'cash_at_delivery:pay_now'
    );
    expect(screen.getByTestId('cta')).toHaveTextContent('Passer la commande');

    await fireEvent.press(screen.getByTestId('payment-option-online-delivery'));
    expect(checked()).toEqual(['payment-option-online-delivery']);
    expect(screen.getByTestId('selection')).toHaveTextContent('online:pay_now');
    expect(screen.getByTestId('cta')).toHaveTextContent('Payer avec MoMo');
  });

  it('renders the unified choices in English', async () => {
    await act(async () => {
      await i18n.changeLanguage('en');
    });
    await mount(<Harness />);
    expect(screen.getByText('Pay now with Mobile Money')).toBeTruthy();
    expect(screen.getByText('Pay on delivery')).toBeTruthy();
    expect(
      screen.getByText('Pay the courier in cash or Mobile Money on delivery.')
    ).toBeTruthy();
  });

  it('does not show pay on delivery when it is not offered', async () => {
    await mount(<Harness cash={false} />);
    expect(screen.getAllByRole('radio')).toHaveLength(1);
    expect(screen.queryByText('Paiement à la livraison')).toBeNull();
  });

  it('shows only the unified pay on delivery card when paying now is disabled', async () => {
    await mount(<Harness payNowEnabled={false} hasDeposit />);
    expect(screen.getAllByRole('radio')).toHaveLength(1);
    expect(screen.queryByTestId('payment-option-online-delivery')).toBeNull();
    await fireEvent.press(
      screen.getByTestId('payment-option-cash-at-delivery')
    );
    expect(checked()).toEqual(['payment-option-cash-at-delivery']);
    expect(
      screen.queryByText(
        'Payez un acompte maintenant. À l’arrivée de l’agent, approuvez le paiement Mobile Money du reste à payer.'
      )
    ).toBeNull();
  });

  it('keeps card checkout and its submit label', async () => {
    await mount(<HarnessCashCard />);
    expect(screen.queryByTestId('cash-at-delivery-option-card')).toBeNull();
    expect(screen.queryByText('Paiement à la livraison')).toBeNull();
    expect(
      screen.queryByTestId('payment-option-mobile-money-at-delivery')
    ).toBeNull();
    expect(
      screen.queryByText('Payer par Mobile Money à la livraison')
    ).toBeNull();
    expect(screen.queryByTestId('payment-option-cash-at-delivery')).toBeNull();
    expect(screen.getByTestId('cta')).toHaveTextContent('Payer maintenant');
  });

  it('renders pickup choices', async () => {
    const onSelect = jest.fn();
    await mount(
      <CashAtPickupSelectorCard
        selectedMethod="online"
        onSelectMethod={onSelect}
        cashEligible
        cashOnlyMarket={false}
        hasActiveOnlineRail
        onlineMethod="MOBILE_MONEY"
        mobileMoneyAtPickup
      />
    );
    expect(screen.getByText('Payer par Mobile Money au retrait')).toBeTruthy();
    await fireEvent.press(screen.getByText('Espèces au retrait'));
    expect(onSelect).toHaveBeenCalledWith('cash_at_pickup');
  });

  it.each([{ hide: false }, { hide: true }])(
    'service fee subtitle (hidden: $hide)',
    async ({ hide }) => {
      await mount(
        <PlaceOrderSummaryCard
          discountError={null}
          thumb={null}
          itemName="Rice"
          storeName="Store"
          currency="XAF"
          unitMoney="4 000 FCFA"
          quantity={1}
          subtotal={4000}
          fulfillment="delivery"
          deliveryFeeLoading={false}
          deliveryFeeError={null}
          deliveryAddressMissing={false}
          deliveryAmount={0}
          deliveryFullBefore={0}
          showFirstDeliveryDiscount={false}
          firstDeliveryDiscountAmount={0}
          grandTotal={4100}
          serviceFee={100}
          hideServiceFeeHint={hide}
          discountDraft=""
          onDiscountDraftChange={jest.fn()}
          onApplyDiscount={jest.fn()}
          onClearDiscount={jest.fn()}
          discountLoading={false}
          appliedDiscountCode=""
          discountPercentage={0}
          discountAmount={0}
        />
      );
      expect(screen.getByText('Frais de service')).toBeTruthy();
      if (hide)
        expect(screen.queryByText('Pour un paiement sécurisé')).toBeNull();
      else expect(screen.getByText('Pour un paiement sécurisé')).toBeTruthy();
    }
  );
});

describe('cash checkout orchestrator', () => {
  it.each([
    {
      method: 'cash_at_delivery' as const,
      timing: 'pay_at_delivery' as const,
      cart: false,
    },
    {
      method: 'cash_at_delivery' as const,
      timing: 'pay_at_delivery' as const,
      cart: true,
    },
    {
      method: 'cash_at_pickup' as const,
      timing: 'pay_at_pickup' as const,
      cart: false,
    },
  ])(
    'completes $method without starting a payment (cart: $cart)',
    async ({ method, timing, cart }) => {
      jest.clearAllMocks();
      mockCreateOrder.mockResolvedValue({
        success: true,
        order: {
          id: 'order-1',
          order_number: 'ORD-1',
          payment_method: method,
          payment_timing: timing,
          payment_source: 'cash',
        },
      });
      let checkout: ReturnType<typeof useCheckoutOrchestrator>;
      function Probe() {
        checkout = useCheckoutOrchestrator();
        return null;
      }
      await mount(<Probe />);
      const payload = {
        items: [{ business_inventory_id: 'inventory-1', quantity: 1 }],
        fulfillment_method:
          method === 'cash_at_pickup'
            ? ('pickup' as const)
            : ('delivery' as const),
        payment_timing: timing,
        payment_method: method,
      } as CreateOrderPayload;
      const resolvedConfig = { checkout_method: 'MOBILE_MONEY' } as never;
      let outcome: unknown;
      await act(async () => {
        outcome = cart
          ? await checkout.placeCartOrders({
              payloads: [payload],
              resolvedConfig,
            })
          : await checkout.placeSingleOrder({ payload, resolvedConfig });
      });
      expect(mockCreateOrder).toHaveBeenCalledTimes(1);
      expect(mockCreateOrder).toHaveBeenCalledWith(payload);
      expect(outcome).toEqual(
        expect.objectContaining({ type: 'success', paymentRail: null })
      );
      expect(mockStripe).not.toHaveBeenCalled();
    }
  );
});
