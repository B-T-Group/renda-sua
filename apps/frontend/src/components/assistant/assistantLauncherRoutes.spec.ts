import {
  assistantScreenName,
  headerAssistantEntry,
  isAssistantOrbRoute,
  orbReplacesWhatsApp,
  shouldShowAssistantLauncher,
} from './assistantLauncherRoutes';

describe('isAssistantOrbRoute (spec §1 allowlist)', () => {
  it.each([
    '/',
    '/items',
    '/foods',
    '/rentals',
    '/stores',
    '/store/abc-123',
    '/likes',
    '/orders',
  ])('shows on %s (desktop and mobile)', (path) => {
    expect(isAssistantOrbRoute(path, false)).toBe(true);
    expect(isAssistantOrbRoute(path, true)).toBe(true);
  });

  it('item detail: desktop only (mobile has the sticky order bar)', () => {
    expect(isAssistantOrbRoute('/items/abc', false)).toBe(true);
    expect(isAssistantOrbRoute('/items/abc', true)).toBe(false);
  });

  it('order detail: desktop only (mobile has the sticky action bar)', () => {
    const path = '/orders/2b4f0f2c-1111-4222-8333-944445555666';
    expect(isAssistantOrbRoute(path, false)).toBe(true);
    expect(isAssistantOrbRoute(path, true)).toBe(false);
  });

  it.each([
    '/cart',
    '/checkout',
    '/items/abc/place_order',
    '/items/abc/place_order/anon-address',
    '/orders/awaiting-payment',
    '/orders/confirmation',
    '/orders/batch',
    '/orders/abc/messages',
    '/assistant',
    '/messages',
    '/auth/otp',
    '/signup',
    '/dashboard',
    '/open-orders',
    '/business/items',
    '/support',
    '/rentals/xyz',
  ])('is hidden on %s', (path) => {
    expect(isAssistantOrbRoute(path, false)).toBe(false);
    expect(isAssistantOrbRoute(path, true)).toBe(false);
  });
});

describe('assistantScreenName', () => {
  it('maps routes to names the #458 validator accepts, never raw ids', () => {
    expect(assistantScreenName('/')).toBe('home');
    expect(assistantScreenName('/store/7c9e6679-7425-40de-944b-e07fc1f90ae7')).toBe('store_detail');
    expect(assistantScreenName('/orders/7c9e6679-7425-40de-944b-e07fc1f90ae7')).toBe('order_detail');
    expect(assistantScreenName('/items/42')).toBe('item_detail');
    expect(assistantScreenName('/assistant')).toBe('assistant');
    expect(assistantScreenName('/cart')).toBe('cart');
    expect(assistantScreenName('/checkout')).toBe('checkout');
    expect(assistantScreenName('/items/42/place_order')).toBe('place_order');
    expect(assistantScreenName('/orders/awaiting-payment')).toBe('awaiting_payment');
    expect(assistantScreenName('/orders/confirmation')).toBe('order_confirmation');
    expect(assistantScreenName('/orders/7c9e6679-7425-40de-944b-e07fc1f90ae7/messages')).toBe('order_messages');
    expect(assistantScreenName('/rentals/requests')).toBe('rental_requests');
    expect(assistantScreenName('/rentals/7c9e6679-7425-40de-944b-e07fc1f90ae7')).toBe('rental_detail');
    expect(assistantScreenName('/support/tickets')).toBe('support');
    expect(assistantScreenName('/about')).toBe('other');
    for (const p of ['/', '/items', '/store/x', '/orders/y', '/foo/bar']) {
      expect(assistantScreenName(p)).toMatch(/^[A-Za-z0-9_.-]{1,40}$/);
    }
  });
});

describe('persona × route × flag', () => {
  const at = (pathname: string, flagOn: boolean, isClientOrGuest: boolean, isMobile = false) => ({
    flagOn,
    isClientOrGuest,
    pathname,
    isMobile,
  });

  it('flag off: no launcher; client/guest and agent/business get the header character', () => {
    for (const path of ['/', '/items', '/cart']) {
      expect(shouldShowAssistantLauncher(at(path, false, true))).toBe(false);
      expect(orbReplacesWhatsApp(at(path, false, true))).toBe(false);
      expect(headerAssistantEntry(at(path, false, true))).toBe('character');
      expect(shouldShowAssistantLauncher(at(path, false, false))).toBe(false);
      expect(orbReplacesWhatsApp(at(path, false, false))).toBe(false);
      expect(headerAssistantEntry(at(path, false, false))).toBe('character');
    }
    // /assistant already has the page character, so hide the nav entry for every persona.
    expect(headerAssistantEntry(at('/assistant', false, true))).toBe('hidden');
    expect(headerAssistantEntry(at('/assistant', false, false))).toBe('hidden');
  });

  it('agent/business: no launcher; header shows the shared character (hidden on /assistant)', () => {
    for (const path of ['/', '/items', '/orders']) {
      expect(shouldShowAssistantLauncher(at(path, true, false))).toBe(false);
      expect(orbReplacesWhatsApp(at(path, true, false))).toBe(false);
      expect(headerAssistantEntry(at(path, true, false))).toBe('character');
    }
    expect(headerAssistantEntry(at('/assistant', true, false))).toBe('hidden');
  });

  it('client/guest with the flag on: launcher + D2 on orb routes, one entry point at a time', () => {
    expect(shouldShowAssistantLauncher(at('/', true, true))).toBe(true);
    expect(orbReplacesWhatsApp(at('/', true, true))).toBe(true);
    expect(headerAssistantEntry(at('/', true, true))).toBe('hidden');
    // /assistant: no launcher, no WhatsApp bubble, no header robot.
    expect(shouldShowAssistantLauncher(at('/assistant', true, true))).toBe(false);
    expect(orbReplacesWhatsApp(at('/assistant', true, true))).toBe(true);
    expect(headerAssistantEntry(at('/assistant', true, true))).toBe('hidden');
    // Cart/checkout: the bubble keeps today's behaviour; the header shows the 28 px character.
    expect(shouldShowAssistantLauncher(at('/cart', true, true))).toBe(false);
    expect(orbReplacesWhatsApp(at('/cart', true, true))).toBe(false);
    expect(headerAssistantEntry(at('/cart', true, true))).toBe('character');
    // Mobile item detail: launcher hidden, header character instead.
    expect(shouldShowAssistantLauncher(at('/items/a', true, true, true))).toBe(false);
    expect(headerAssistantEntry(at('/items/a', true, true, true))).toBe('character');
    // Mobile order detail: launcher hidden, header character instead.
    expect(
      shouldShowAssistantLauncher(
        at('/orders/2b4f0f2c-1111-4222-8333-944445555666', true, true, true)
      )
    ).toBe(false);
    expect(
      headerAssistantEntry(
        at('/orders/2b4f0f2c-1111-4222-8333-944445555666', true, true, true)
      )
    ).toBe('character');
  });
});
