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
      titleKey: 'brandIntro.who.businessTitle',
      title: 'Sell my products',
      bodyKey: 'brandIntro.who.businessBody',
      body: 'Put your shop online',
    },
    {
      id: 'agent',
      icon: 'moped',
      accent: true,
      titleKey: 'brandIntro.who.agentTitle',
      title: 'Deliver and earn',
      bodyKey: 'brandIntro.who.agentBody',
      body: 'Take delivery jobs near you',
    },
    {
      id: 'shopper',
      icon: 'cart',
      titleKey: 'brandIntro.who.shopperTitle',
      title: 'Shop or rent',
      bodyKey: 'brandIntro.who.shopperBody',
      body: 'Find what you need nearby',
    },
  ] as BrandIntroRow[],
};
