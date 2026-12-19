import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ StyleSheet: { create: (s: unknown) => s }, View: 'View' }));
vi.mock('react-native-paper', () => ({ Text: 'Text' }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'en' } }) }));
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({}) }));
vi.mock('../../hooks/business/useSellerCommissionRate', () => ({
  parsePriceInput: (v: unknown) => Number(v),
  useSellerCommissionRate: () => 7,
  useSellerPickupCommissionRate: () => 7,
}));
vi.mock('../../utils/agentHomeMode', () => ({ earnMoney: (n: number) => String(n) }));

import { pickupBuyerPrice } from './BuyerPriceHint';

describe('pickupBuyerPrice (price-entry hint, flat markup)', () => {
  it('returns null when pickup rate equals delivery rate (all fulfillment types share the same rate)', () => {
    expect(pickupBuyerPrice(1000, 7, 1070, 'XAF')).toBeNull();
    expect(pickupBuyerPrice(10, 12, 11.2, 'CAD')).toBeNull();
  });
  it('shows pickup price only if pickup rate is strictly lower than delivery', () => {
    expect(pickupBuyerPrice(1000, 5, 1070, 'XAF')).toBe(1050);
    expect(pickupBuyerPrice(10, 5, 11.2, 'CAD')).toBe(10.5);
  });
  it('hidden while unknown or invalid', () => {
    expect(pickupBuyerPrice(1000, null, 1070, 'XAF')).toBeNull();
    expect(pickupBuyerPrice(null, 5, 1070, 'XAF')).toBeNull();
  });
});
