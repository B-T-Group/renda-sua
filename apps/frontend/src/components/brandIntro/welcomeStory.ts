/** Header stories, restored from the first-time intro slides (#1033, #1034). */
export const WELCOME_STORY_INTERVAL_MS = 4000;
export const WELCOME_STORY_IDS = ['together', 'payAndReceive', 'earn'] as const;
export type WelcomeStoryId = (typeof WELCOME_STORY_IDS)[number];

type StoryCopy = {
  how: string;
  close: string;
  note: string;
  slide: string;
  slides: Record<WelcomeStoryId, { title: string; body: string }>;
};

const en: StoryCopy = {
  how: 'How Rendasua works',
  close: 'Close',
  note: 'Options vary by country or business.',
  slide: 'Slide',
  slides: {
    together: {
      title: 'Buy. Sell. Rent. Deliver.',
      body: 'Rendasua is the marketplace that brings them together in one app.',
    },
    payAndReceive: {
      title: 'Pay in the app. Get it your way.',
      body: 'Mobile Money or card, depending on your country. Delivered by a local agent, or pick it up at the store.',
    },
    earn: {
      title: 'Do it your way.',
      body: 'Businesses: bring your shop online and sell or rent. Agents: take delivery jobs or refer businesses.',
    },
  },
};

const fr: StoryCopy = {
  how: 'Comment fonctionne Rendasua',
  close: 'Fermer',
  note: 'Options variables selon le pays ou l’entreprise.',
  slide: 'Diapositive',
  slides: {
    together: {
      title: 'Achetez. Vendez. Louez. Livrez.',
      body: 'Rendasua est la place de marché qui rassemble tout cela dans une seule application.',
    },
    payAndReceive: {
      title: 'Payez dans l’app. Recevez comme vous voulez.',
      body: 'Mobile Money ou carte, selon votre pays. Livraison par un agent local, ou retrait en magasin.',
    },
    earn: {
      title: 'Faites-le à votre façon.',
      body: 'Entreprises : mettez votre boutique en ligne pour vendre ou louer. Agents : effectuez des livraisons ou parrainez des entreprises.',
    },
  },
};

export function welcomeStoryCopy(language?: string): StoryCopy {
  const copy = language?.toLowerCase().startsWith('fr') ? fr : en;
  if (copy === en) return copy;
  const fix = (value: string) => value.replace(/ :/g, ' :');
  return {
    ...copy,
    slides: {
      together: copy.slides.together,
      payAndReceive: copy.slides.payAndReceive,
      earn: {
        title: copy.slides.earn.title,
        body: fix(copy.slides.earn.body),
      },
    },
  };
}

export function nextWelcomeStory(index: number): number {
  return (index + 1) % WELCOME_STORY_IDS.length;
}

export function swipeWelcomeStory(index: number, dx: number, vx = 0): number {
  const last = WELCOME_STORY_IDS.length - 1;
  if (dx <= -40 || (dx < -10 && vx < -0.5)) return Math.min(last, index + 1);
  if (dx >= 40 || (dx > 10 && vx > 0.5)) return Math.max(0, index - 1);
  return index;
}
