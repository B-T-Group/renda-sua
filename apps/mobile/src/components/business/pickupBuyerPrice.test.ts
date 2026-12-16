import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ StyleSheet: { create: (s: unknown) => s }, View: 'View' }));
vi.mock('react-native-paper', () => ({ Text: 'Text' }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'en' } }) }));
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({}) }));
vi.mock('../../hooks/business/useSellerCommissionRate', () => ({
  parsePriceInput: (v: unknown) => Number(v),
  useSellerCommissionRate: () => 7,
  useSellerPickupCommissionRate: () => 6,
}));
vi.mock('../../utils/agentHomeMode', () => ({ earnMoney: (n: number) => String(n) }));

import { pickupBuyerPrice } from './BuyerPriceHint';

describe('pickupBuyerPrice (price-entry hint)', () => {
  it('net 1,000 XAF: 1,064 for pickup next to 1,075 for delivery', () => {
    expect(pickupBuyerPrice(1000, 6, 1075, 'XAF')).toBe(1064);
  });
  it('CAD 10.00 at 6 %: 10.64', () => {
    expect(pickupBuyerPrice(10, 6, 11.36, 'CAD')).toBe(10.64);
  });
  it('hidden during the launch promo (0 %: same as delivery) or while unknown', () => {
    expect(pickupBuyerPrice(1000, 0, 1000, 'XAF')).toBeNull();
    expect(pickupBuyerPrice(1000, null, 1075, 'XAF')).toBeNull();
    expect(pickupBuyerPrice(null, 6, 1075, 'XAF')).toBeNull();
  });
});
