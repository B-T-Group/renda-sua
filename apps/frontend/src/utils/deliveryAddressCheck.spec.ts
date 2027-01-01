import {
  deliveryAddressCheckBlocks,
  deliveryAddressCheckStatus,
  deliveryUnavailableCopy,
} from './deliveryAddressCheck';

const coverage = { scheduledOnly: false };
const t = (_key: string, fallback: string) => fallback;

describe('deliveryAddressCheckStatus', () => {
  it('does not judge delivery before it is chosen', () => {
    expect(
      deliveryAddressCheckStatus({
        isDelivery: false,
        addressId: 'a1',
        loading: false,
        availability: { available: false, unavailable_category: 'out_of_range' },
        coverage,
        preflightLoaded: true,
      })
    ).toBe('not_delivery');
  });

  it('asks for an address before checking, even if an earlier check failed', () => {
    expect(
      deliveryAddressCheckStatus({
        isDelivery: true,
        addressId: '',
        loading: false,
        availability: { available: false, unavailable_category: 'no_agent' },
        coverage,
        preflightLoaded: true,
      })
    ).toBe('needs_address');
  });

  it('is checking while the preflight for the address runs', () => {
    expect(
      deliveryAddressCheckStatus({
        isDelivery: true,
        addressId: 'a1',
        loading: true,
        availability: { available: false },
        coverage,
        preflightLoaded: true,
      })
    ).toBe('checking');
    expect(
      deliveryAddressCheckStatus({
        isDelivery: true,
        addressId: 'a1',
        loading: false,
        availability: { available: true },
        coverage,
        preflightLoaded: false,
      })
    ).toBe('checking');
  });

  it('reports unavailable only for the selected address', () => {
    expect(
      deliveryAddressCheckStatus({
        isDelivery: true,
        addressId: 'far',
        loading: false,
        availability: { available: false, unavailable_category: 'out_of_range' },
        coverage,
        preflightLoaded: true,
      })
    ).toBe('unavailable');
  });

  it('keeps scheduled-only dedicated coverage available', () => {
    expect(
      deliveryAddressCheckStatus({
        isDelivery: true,
        addressId: 'a1',
        loading: false,
        availability: { available: false },
        coverage: { scheduledOnly: true },
        preflightLoaded: true,
      })
    ).toBe('available');
  });

  it('treats a missing availability payload as available once the check finished', () => {
    expect(
      deliveryAddressCheckStatus({
        isDelivery: true,
        addressId: 'a1',
        loading: false,
        availability: null,
        coverage,
        preflightLoaded: true,
      })
    ).toBe('available');
  });

  it('blocks continue until the selected address is confirmed deliverable', () => {
    expect(deliveryAddressCheckBlocks('needs_address')).toBe(true);
    expect(deliveryAddressCheckBlocks('checking')).toBe(true);
    expect(deliveryAddressCheckBlocks('unavailable')).toBe(true);
    expect(deliveryAddressCheckBlocks('available')).toBe(false);
    expect(deliveryAddressCheckBlocks('not_delivery')).toBe(false);
  });
});

describe('deliveryUnavailableCopy', () => {
  it('maps out of range to the change-address message', () => {
    expect(deliveryUnavailableCopy('out_of_range', true, t)).toEqual({
      message: 'This address is outside the store’s delivery area.',
      action: 'change_address',
    });
  });

  it('maps no agent to a pickup suggestion when pickup exists', () => {
    const copy = deliveryUnavailableCopy('no_agent', true, t);
    expect(copy.message).toContain('No delivery agent is available near the store right now.');
    expect(copy.message).toContain('store pickup');
    expect(copy.action).toBe('pickup');
    expect(deliveryUnavailableCopy('no_agent', false, t).action).toBeNull();
  });

  it('keeps other reasons generic', () => {
    expect(deliveryUnavailableCopy('unavailable', false, t).message).toBe(
      'Delivery is currently unavailable.'
    );
    expect(deliveryUnavailableCopy(undefined, false, t).message).toBe(
      'Delivery is currently unavailable.'
    );
  });
});
