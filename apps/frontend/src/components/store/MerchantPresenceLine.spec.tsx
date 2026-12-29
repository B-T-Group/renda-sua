import { act, render, screen } from '@testing-library/react';
import React from 'react';
import { CheckoutDelayNotes, MerchantDelayNote, MerchantPresenceLine } from './MerchantPresenceLine';
import { RestaurantAboutCard } from '../restaurants/RestaurantSideCards';
import type { RestaurantRow } from '../../types/restaurants';
import type { MerchantPresence } from '../../utils/merchantPresence';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, defaultValue?: string, opts?: Record<string, unknown>) =>
      typeof defaultValue === 'string'
        ? defaultValue.replace(/\{\{(\w+)\}\}/g, (_m, k) => String(opts?.[k] ?? ''))
        : _key,
    i18n: { language: 'en' },
  }),
}));

const p = (state: MerchantPresence['state'], unit: MerchantPresence['last_active']['unit'], value: number | null = null): MerchantPresence => ({
  state,
  last_active: { unit, value },
});

describe('MerchantPresenceLine', () => {
  afterEach(() => jest.useRealTimers());

  it('renders the label', () => {
    render(<MerchantPresenceLine presence={p('recent', 'minutes', 15)} />);
    expect(screen.getByText('Seller active 15 min ago')).toBeTruthy();
  });

  it('renders nothing for offline on item pages or missing data', () => {
    const { container } = render(
      <>
        <MerchantPresenceLine presence={p('offline', 'hours', 2)} surface="item" />
        <MerchantPresenceLine presence={null} />
        <MerchantDelayNote source={{ may_delay_confirmation: false }} />
        <CheckoutDelayNotes groups={[]} />
      </>
    );
    expect(container.textContent).toBe('');
  });

  it('ages without another request', () => {
    jest.useFakeTimers();
    render(<MerchantPresenceLine presence={p('online', 'now')} />);
    expect(screen.getByText('Seller online')).toBeTruthy();
    act(() => {
      jest.advanceTimersByTime(5 * 60_000);
    });
    expect(screen.getByText('Seller active 5 min ago')).toBeTruthy();
  });

  it('shows the delay note', () => {
    render(<CheckoutDelayNotes groups={[{ business_name: 'A' }, { business_name: 'Chez Ama', may_delay_confirmation: true }]} />);
    expect(screen.getByTestId('merchant-delay-note').textContent).toBe(
      'Chez Ama · This store hasn’t been active recently. Confirming your order may take longer.'
    );
  });

  it('appears in the restaurant about card', () => {
    render(<RestaurantAboutCard restaurant={{ presence: p('offline', 'yesterday') } as RestaurantRow} />);
    expect(screen.getByText('Last active yesterday')).toBeTruthy();
  });
});
