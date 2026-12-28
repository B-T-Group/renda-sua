import { act, renderHook } from '@testing-library/react';
import { ReactNode, StrictMode } from 'react';
import { capturePostHogEvent } from '../utils/posthog';
import { trackReferralShared } from '../utils/referralAnalytics';
import { CartItem, CartProvider, useCart } from './CartContext';

jest.mock('../utils/posthog', () => ({ capturePostHogEvent: jest.fn() }));
jest.mock('notistack', () => ({
  useSnackbar: () => ({ enqueueSnackbar: jest.fn() }),
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, defaultValue: string) => defaultValue,
  }),
}));

const capture = capturePostHogEvent as jest.Mock;
const wrapper = ({ children }: { children: ReactNode }) => (
  <StrictMode>
    <CartProvider>{children}</CartProvider>
  </StrictMode>
);
const item = (id = 'listing-1', quantity = 2): CartItem => ({
  inventoryItemId: id,
  quantity,
  businessId: 'business-1',
  businessLocationId: 'location-1',
  sellerCountry: 'CM',
  itemData: { name: 'Test item', price: 1000, currency: 'XAF' },
});

describe('web cart and referral analytics', () => {
  beforeEach(() => {
    localStorage.clear();
    capture.mockReset();
  });

  it('tracks additions and quantity increases once, but not decreases', () => {
    const { result } = renderHook(() => useCart(), { wrapper });
    act(() => result.current.addToCart(item()));
    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith(
      'add_to_cart',
      expect.objectContaining({
        inventory_item_id: 'listing-1',
        business_id: 'business-1',
        quantity: 2,
        unit_price: 1000,
        value: 2000,
        currency: 'XAF',
        country_code: 'CM',
        add_source: 'add_to_cart',
      })
    );
    act(() => result.current.updateQuantity('listing-1', 3));
    expect(capture).toHaveBeenCalledTimes(2);
    expect(capture).toHaveBeenLastCalledWith(
      'add_to_cart',
      expect.objectContaining({ quantity: 1, add_source: 'cart_quantity' })
    );
    act(() => result.current.updateQuantity('listing-1', 1));
    expect(capture).toHaveBeenCalledTimes(2);
  });

  it('tracks reorders but not silent cart replacement', () => {
    const { result } = renderHook(() => useCart(), { wrapper });
    act(() => result.current.replaceItems([item()]));
    expect(capture).not.toHaveBeenCalled();
    act(() => result.current.replaceItems([item('listing-2')], 'reorder'));
    act(() => result.current.addItems([item('listing-3')]));
    expect(capture.mock.calls.map((c) => c[1].add_source)).toEqual([
      'reorder',
      'bulk',
    ]);
  });

  it('keeps the cart working if analytics throws', () => {
    capture.mockImplementation(() => {
      throw new Error('analytics');
    });
    const { result } = renderHook(() => useCart(), { wrapper });
    act(() => result.current.addToCart(item()));
    expect(result.current.cartItems).toHaveLength(1);
  });

  it('tracks referral sharing', () => {
    trackReferralShared('agent', 'copy', 'agent_referral_card');
    expect(capture).toHaveBeenCalledWith('referral_shared', {
      referrer_type: 'agent',
      share_method: 'copy',
      share_source: 'agent_referral_card',
    });
  });
});
