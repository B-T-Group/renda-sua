/**
 * Role intro: 3 full-screen slides shown once per role on this device, right after
 * signing up as that role or after an existing user adds it.
 * Every promise here must be true in the product today (see PR description for the audit).
 */
export type RoleIntroPersona = 'agent' | 'business' | 'client';

export type RoleIntroChip = {
  icon: string;
  /** i18n key under roleIntro.chips */
  key: string;
  label: string;
  /** Gold "now" chip. One per slide at most. */
  accent?: boolean;
};

export type RoleIntroSlide = {
  id: string;
  /** Big glyph in the hero circle (MaterialCommunityIcons name). */
  icon: string;
  titleKey: string;
  title: string;
  bodyKey: string;
  body: string;
  chips: RoleIntroChip[];
};

const chip = (icon: string, key: string, label: string, accent = false): RoleIntroChip => ({
  icon,
  key: `roleIntro.chips.${key}`,
  label,
  accent,
});

const slide = (
  persona: RoleIntroPersona,
  id: string,
  icon: string,
  title: string,
  body: string,
  chips: RoleIntroChip[]
): RoleIntroSlide => ({
  id: `${persona}.${id}`,
  icon,
  titleKey: `roleIntro.${persona}.${id}.title`,
  title,
  bodyKey: `roleIntro.${persona}.${id}.body`,
  body,
  chips,
});

export const ROLE_INTRO_SLIDES: Record<RoleIntroPersona, RoleIntroSlide[]> = {
  agent: [
    slide('agent', 'deliver', 'moped', 'Earn on every delivery',
      'Pick the orders near you, deliver them and keep most of the delivery fee.',
      [chip('map-marker-check', 'nearYou', 'Near you'), chip('cash-plus', 'earnings', 'Earnings', true)]),
    slide('agent', 'refer', 'storefront', 'Bring shops. Earn on their sales.',
      'Share your agent code. Get a bonus when a shop gets going, then a commission on every completed sale.',
      [chip('account-plus', 'yourCode', 'Your code'), chip('cash-multiple', 'everySale', 'On every sale', true)]),
    slide('agent', 'grow', 'trending-up', 'Help them sell more',
      'Help your shops add products and land their first orders. Their growth is your income.',
      [chip('package-variant-plus', 'products', 'Products'), chip('receipt', 'firstOrders', 'First orders', true)]),
  ],
  business: [
    slide('business', 'channels', 'storefront-outline', 'Sell. Rent. Export.',
      'Your products, your rentals and your exports, all in one app.',
      [chip('tag', 'sell', 'Sell'), chip('key-variant', 'rent', 'Rent'), chip('earth', 'export', 'Export', true)]),
    // Follow-up: once courier send (parcel sending) ships, add it as a
    // fulfilment option on this slide (and the shopper "receive" slide if
    // clients can send parcels). Do not mention it in copy until then.
    slide('business', 'fulfil', 'truck-fast', 'Deliver your way',
      'Delivery by our agents or pickup at your store. You choose for each location.',
      [chip('moped', 'delivery', 'Delivery', true), chip('store-marker', 'pickup', 'Pickup')]),
    slide('business', 'pay', 'cellphone-check', 'Get paid in the app',
      'Customers pay by Mobile Money or card, depending on the country. Follow every order from your phone.',
      [chip('cellphone-wireless', 'mobileMoney', 'Mobile Money', true), chip('credit-card-outline', 'card', 'Card')]),
  ],
  client: [
    slide('client', 'discover', 'shopping', 'Buy. Rent. Import.',
      'Shop stores near you, rent what you need and order goods from abroad.',
      [chip('cart', 'buy', 'Buy', true), chip('key-variant', 'rent', 'Rent'), chip('airplane', 'import', 'Import')]),
    slide('client', 'receive', 'moped', 'Delivered or picked up',
      'Get it delivered by a nearby agent, or pick it up at the store.',
      [chip('home-map-marker', 'delivery', 'Delivery', true), chip('store-marker', 'pickup', 'Pickup')]),
    slide('client', 'pay', 'cellphone-check', 'Pay right in the app',
      'Mobile Money or card, depending on your country. And your delivery isn’t done until you say so.',
      [chip('cellphone-wireless', 'mobileMoney', 'Mobile Money', true), chip('credit-card-outline', 'card', 'Card')]),
  ],
};

export const ROLE_INTRO_CTA: Record<RoleIntroPersona, { key: string; label: string }> = {
  agent: { key: 'roleIntro.agent.cta', label: 'Start earning' },
  business: { key: 'roleIntro.business.cta', label: 'Set up my store' },
  client: { key: 'roleIntro.client.cta', label: 'Start shopping' },
};

export function roleIntroSlides(persona: RoleIntroPersona): RoleIntroSlide[] {
  return ROLE_INTRO_SLIDES[persona] ?? ROLE_INTRO_SLIDES.client;
}
