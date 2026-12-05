/** Pre-chooser brand intro (2 slides, once per device). Copy only claims what the product already does. */
export type BrandIntroSlideId = 'together' | 'payAndReceive';

export const BRAND_INTRO_SLIDES: Array<{
  id: BrandIntroSlideId;
  titleKey: string;
  title: string;
  bodyKey: string;
  body: string;
}> = [
  {
    id: 'together',
    titleKey: 'ftue.brandIntro.slide1.title',
    title: 'Buy. Sell. Rent. Deliver.',
    bodyKey: 'ftue.brandIntro.slide1.body',
    body: 'Rendasua is the marketplace that brings them together in one app.',
  },
  {
    id: 'payAndReceive',
    titleKey: 'ftue.brandIntro.slide2.title',
    title: 'Pay in the app. Get it your way.',
    bodyKey: 'ftue.brandIntro.slide2.body',
    body: 'Mobile Money or card, depending on your country. Delivered by a local agent, or pick it up at the store.',
  },
];
