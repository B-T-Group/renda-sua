/**
 * Pre-chooser brand intro (2 slides, once per device): who Rendasua is, then why us.
 * Copy only claims what the product already does; see the PR for the claim audit.
 */
export type BrandIntroSlideId = 'who' | 'why';
export type BrandIntroAudience = 'business' | 'agent' | 'shopper';

export interface BrandIntroRow {
  id: BrandIntroAudience;
  icon: string;
  accent?: boolean;
  titleKey: string;
  title: string;
  bodyKey: string;
  body: string;
}

export interface BrandIntroChip {
  icon: string;
  key: string;
  label: string;
  accent?: boolean;
}

export interface BrandIntroGroup {
  id: BrandIntroAudience;
  icon: string;
  accent?: boolean;
  titleKey: string;
  title: string;
  chips: BrandIntroChip[];
}

export const BRAND_INTRO_WHO = {
  id: 'who' as const,
  titleKey: 'ftue.brandIntro.who.title',
  title: 'Your market, in one app.',
  rows: [
    {
      id: 'business',
      icon: 'storefront-outline',
      titleKey: 'ftue.brandIntro.audience.business',
      title: 'Businesses',
      bodyKey: 'ftue.brandIntro.who.business',
      body: 'Bring your business online.',
    },
    {
      id: 'agent',
      icon: 'moped',
      accent: true,
      titleKey: 'ftue.brandIntro.audience.agent',
      title: 'Agents',
      bodyKey: 'ftue.brandIntro.who.agent',
      body: 'Take delivery jobs. Grow with referrals.',
    },
    {
      id: 'shopper',
      icon: 'cart-outline',
      titleKey: 'ftue.brandIntro.audience.shopper',
      title: 'Shoppers',
      bodyKey: 'ftue.brandIntro.who.shopper',
      body: 'Shop and rent online.',
    },
  ] as BrandIntroRow[],
};

export const BRAND_INTRO_WHY = {
  id: 'why' as const,
  titleKey: 'ftue.brandIntro.why.title',
  title: 'Do it your way.',
  groups: [
    {
      id: 'business',
      icon: 'storefront-outline',
      titleKey: 'ftue.brandIntro.audience.business',
      title: 'Businesses',
      chips: [
        { icon: 'store-marker', key: 'ftue.brandIntro.chips.pickup', label: 'Pickup' },
        { icon: 'moped', key: 'ftue.brandIntro.chips.delivery', label: 'Delivery' },
        { icon: 'truck-fast-outline', key: 'ftue.brandIntro.chips.shipping', label: 'Shipping' },
        { icon: 'silverware-fork-knife', key: 'ftue.brandIntro.chips.eatIn', label: 'Eat-in' },
        { icon: 'key-variant', key: 'ftue.brandIntro.chips.rentals', label: 'Rentals' },
        { icon: 'earth', key: 'ftue.brandIntro.chips.export', label: 'Export', accent: true },
      ],
    },
    {
      id: 'agent',
      icon: 'moped',
      accent: true,
      titleKey: 'ftue.brandIntro.audience.agent',
      title: 'Agents',
      chips: [
        { icon: 'map-marker-check', key: 'ftue.brandIntro.chips.jobs', label: 'Delivery jobs' },
        { icon: 'account-plus', key: 'ftue.brandIntro.chips.referrals', label: 'Referrals', accent: true },
      ],
    },
    {
      id: 'shopper',
      icon: 'cart-outline',
      titleKey: 'ftue.brandIntro.audience.shopper',
      title: 'Shoppers',
      chips: [
        { icon: 'cart', key: 'ftue.brandIntro.chips.shop', label: 'Shop' },
        { icon: 'key-variant', key: 'ftue.brandIntro.chips.rent', label: 'Rent' },
        { icon: 'cellphone-check', key: 'ftue.brandIntro.chips.pay', label: 'Mobile Money or card' },
      ],
    },
  ] as BrandIntroGroup[],
  noteKey: 'ftue.brandIntro.why.note',
  note: 'Options vary by country or business.',
};

export const BRAND_INTRO_SLIDE_IDS: BrandIntroSlideId[] = ['who', 'why'];
