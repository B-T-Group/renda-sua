import React from 'react';
import { screen } from '@testing-library/react-native';
import { renderWithProviders } from '../../__tests__/test-utils';
import { ThemeProvider } from '../../contexts/ThemeContext';
import { OrderOfferView } from './OrderOfferView';
import type { OrderOfferDetails, OrderOfferKind } from '../../types/orderOffer';

jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('./OfferCountdownRing', () => ({ OfferCountdownRing: () => null }));

const details = (offerKind: OrderOfferKind): OrderOfferDetails => ({
  orderId: 'o1',
  orderNumber: '86354214',
  expiresAt: new Date(Date.now() + 60_000).toISOString(),
  ttlSeconds: 120,
  distanceKm: 2,
  estimatedEarnings: 1500,
  currency: 'XAF',
  estimatedDeliveryMinutes: 20,
  pickup: { businessName: 'Bio Market', locationName: 'Bio Market Akwa', city: 'Douala', state: 'Littoral' },
  dropoff: { city: 'Douala', state: 'Littoral' },
  offerKind,
});

const renderOffer = (kind: OrderOfferKind) =>
  renderWithProviders(
    <ThemeProvider>
      <OrderOfferView
        uiState="active"
        details={details(kind)}
        message={null}
        secondsLeft={60}
        onAccept={jest.fn()}
        onDecline={jest.fn()}
        onClose={jest.fn()}
        onGoToAvailable={jest.fn()}
      />
    </ThemeProvider>
  );

describe('OrderOfferView Priority tag', () => {
  it('shows Priority on a dedicated offer', async () => {
    await renderOffer('dedicated');
    expect(await screen.findByText('Priority')).toBeTruthy();
    expect(screen.getByText('Dedicated · Bio Market Akwa')).toBeTruthy();
  });

  it('does not show Priority on a standard offer', async () => {
    await renderOffer('standard');
    expect(screen.queryByText('Priority')).toBeNull();
  });
});
