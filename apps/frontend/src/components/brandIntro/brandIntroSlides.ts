/**
 * Pre-chooser brand intro (2 slides, once per device): who Rendasua is, then why us.
 * Copy only claims what the product already does; see the PR for the claim audit.
 * Icons are string ids here and mapped to MUI icons in BrandIntro.tsx.
 */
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
  titleKey: 'brandIntro.who.title',
  title: 'Your market, in one app.',
  rows: [
    {
      id: 'business',
      icon: 'storefront',
      titleKey: 'brandIntro.audience.business',
      title: 'Businesses',
      bodyKey: 'brandIntro.who.business',
      body: 'Bring your business online.',
    },
    {
      id: 'agent',
      icon: 'moped',
      accent: true,
      titleKey: 'brandIntro.audience.agent',
      title: 'Agents',
      bodyKey: 'brandIntro.who.agent',
      body: 'Take delivery jobs. Grow with referrals.',
    },
    {
      id: 'shopper',
      icon: 'cart',
      titleKey: 'brandIntro.audience.shopper',
      title: 'Shoppers',
      bodyKey: 'brandIntro.who.shopper',
      body: 'Shop and rent online.',
    },
  ] as BrandIntroRow[],
};

export const BRAND_INTRO_WHY = {
  titleKey: 'brandIntro.why.title',
  title: 'Do it your way.',
  groups: [
    {
      id: 'business',
      icon: 'storefront',
      titleKey: 'brandIntro.audience.business',
      title: 'Businesses',
      chips: [
        { icon: 'pickup', key: 'brandIntro.chips.pickup', label: 'Pickup' },
        { icon: 'delivery', key: 'brandIntro.chips.delivery', label: 'Delivery' },
        { icon: 'shipping', key: 'brandIntro.chips.shipping', label: 'Shipping' },
        { icon: 'eatIn', key: 'brandIntro.chips.eatIn', label: 'Eat-in' },
        { icon: 'rentals', key: 'brandIntro.chips.rentals', label: 'Rentals' },
        { icon: 'export', key: 'brandIntro.chips.export', label: 'Export', accent: true },
      ],
    },
    {
      id: 'agent',
      icon: 'moped',
      accent: true,
      titleKey: 'brandIntro.audience.agent',
      title: 'Agents',
      chips: [
        { icon: 'jobs', key: 'brandIntro.chips.jobs', label: 'Delivery jobs' },
        { icon: 'referrals', key: 'brandIntro.chips.referrals', label: 'Referrals', accent: true },
      ],
    },
    {
      id: 'shopper',
      icon: 'cart',
      titleKey: 'brandIntro.audience.shopper',
      title: 'Shoppers',
      chips: [
        { icon: 'shop', key: 'brandIntro.chips.shop', label: 'Shop' },
        { icon: 'rent', key: 'brandIntro.chips.rent', label: 'Rent' },
        { icon: 'pay', key: 'brandIntro.chips.pay', label: 'Mobile Money or card' },
      ],
    },
  ] as BrandIntroGroup[],
  noteKey: 'brandIntro.why.note',
  note: 'Options vary by country or business.',
};

export const BRAND_INTRO_SLIDE_COUNT = 2;
