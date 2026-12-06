/**
 * Role intro: 3 full-screen slides shown once per role on this device, right after
 * signing up as that role or after an existing user adds it.
 * Every promise here must be true in the product today (see PR description for the audit).
 */
export type RoleIntroPersona = 'agent' | 'business' | 'client';

/**
 * What a slide set is about. Same as the persona, plus 'rent' (renting out items), which is a
 * business account whose main interest is renting. Only the pre-signup choice uses 'rent'.
 */
export type RoleIntroTrack = RoleIntroPersona | 'rent';

export const ROLE_INTRO_TRACK_PERSONA: Record<RoleIntroTrack, RoleIntroPersona> = {
  agent: 'agent',
  business: 'business',
  client: 'client',
  rent: 'business',
};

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
  persona: RoleIntroTrack,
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

export const ROLE_INTRO_SLIDES: Record<RoleIntroTrack, RoleIntroSlide[]> = {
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
      'Your products, your rentals and your exports, all in one app. Commissions as low as 7%, depending on your region.',
      [chip('tag', 'sell', 'Sell'), chip('key-variant', 'rent', 'Rent'), chip('earth', 'export', 'Export', true)]),
    // Brand intro already lists carrier shipping as "Shipping" / "Expédition".
    // Follow-up: once parcel sending ships, add it here (and on the shopper
    // "receive" slide if clients can send parcels). Do not mention parcel
    // sending in copy until then.
    slide('business', 'fulfil', 'truck-fast', 'Deliver your way',
      'Delivery by our agents, pickup at your store, or eat-in for restaurants. You choose for each location.',
      [chip('moped', 'delivery', 'Delivery', true), chip('store-marker', 'pickup', 'Pickup'), chip('silverware-fork-knife', 'eatIn', 'Eat-in')]),
    slide('business', 'pay', 'cellphone-check', 'Get paid in the app',
      'Customers pay by Mobile Money or card, depending on the country. Follow every order from your phone.',
      [chip('cellphone-wireless', 'mobileMoney', 'Mobile Money', true), chip('credit-card-outline', 'card', 'Card')]),
  ],
  rent: [
    slide('rent', 'list', 'key-variant', 'Rent out what you own',
      'List an item with photos and your price. Renters find it in the app.',
      [chip('camera', 'photos', 'Photos'), chip('tag', 'yourPrice', 'Your price', true)]),
    slide('rent', 'accept', 'calendar-check', 'You choose who rents',
      'Renters ask for dates. You accept or decline, and nothing is charged until they confirm.',
      [chip('calendar-search', 'request', 'Request'), chip('check-circle', 'youAccept', 'You accept', true)]),
    slide('rent', 'handover', 'handshake', 'Hand it over, get it back',
      'Renters pick it up from you and the rental starts. You confirm the return when it’s back.',
      [chip('store-marker', 'pickup', 'Pickup', true), chip('keyboard-return', 'return', 'Return')]),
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

export const ROLE_INTRO_CTA: Record<RoleIntroTrack, { key: string; label: string }> = {
  agent: { key: 'roleIntro.agent.cta', label: 'Start earning' },
  business: { key: 'roleIntro.business.cta', label: 'Set up my store' },
  client: { key: 'roleIntro.client.cta', label: 'Start shopping' },
  rent: { key: 'roleIntro.rent.cta', label: 'Start renting out' },
};

export const ROLE_INTRO_BADGE: Record<RoleIntroTrack, { key: string; label: string }> = {
  agent: { key: 'roleIntro.badge.agent', label: 'For agents' },
  business: { key: 'roleIntro.badge.business', label: 'For businesses' },
  client: { key: 'roleIntro.badge.client', label: 'For shoppers' },
  rent: { key: 'roleIntro.badge.rent', label: 'For renting out' },
};

export function roleIntroSlides(track: RoleIntroTrack): RoleIntroSlide[] {
  return ROLE_INTRO_SLIDES[track] ?? ROLE_INTRO_SLIDES.client;
}
