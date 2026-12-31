/**
 * Step 1 of signup: the welcome screen. Each audience card opens that role's flow.
 * Copy only claims what the product already does.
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
