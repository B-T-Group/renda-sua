import { describe, expect, it } from 'vitest';
import en from '../../../i18n/locales/en.json';
import fr from '../../../i18n/locales/fr.json';

type Dict = Record<string, unknown>;
const get = (d: Dict, path: string): unknown =>
  path.split('.').reduce<unknown>((acc, k) => (acc as Dict | undefined)?.[k], d);

const upload = 'business.onboarding.firstSale.upload';

describe('simplified add-item photo step copy', () => {
  it('uses the short Model A title, subtitle and tile labels', () => {
    expect(get(en as Dict, `${upload}.heroTitle`)).toBe('Add a photo');
    expect(get(en as Dict, 'business.addItem.photos.intro')).toBe('We’ll fill in the listing for you.');
    expect(get(en as Dict, `${upload}.tiles`)).toEqual({ front: 'Front', side: 'Side', light: 'Good light' });

    expect(get(fr as Dict, `${upload}.heroTitle`)).toBe('Ajoutez une photo');
    expect(get(fr as Dict, 'business.addItem.photos.intro')).toBe('Nous remplissons la fiche pour vous.');
    expect(get(fr as Dict, `${upload}.tiles`)).toEqual({ front: 'Face', side: 'Côté', light: 'Bonne lumière' });
  });

  it('keeps a concise rental intro in both languages', () => {
    expect(get(en as Dict, 'business.rentals.wizard.upload.intro')).toBe('Show the item you rent out.');
    expect(get(fr as Dict, 'business.rentals.wizard.upload.intro')).toBe('Montrez l’article à louer.');
  });

  it('keeps keys still used by the selected-photos state and rental minimum', () => {
    for (const d of [en, fr] as Dict[]) {
      for (const key of [
        `${upload}.hintWithPhotos`,
        `${upload}.tips.compact`,
        `${upload}.minPhotosMany`,
        `${upload}.takePhoto`,
        `${upload}.chooseFiles`,
      ]) {
        expect(typeof get(d, key), key).toBe('string');
      }
    }
  });

  it('uses typographic apostrophes in French copy', () => {
    const frStrings = [
      get(fr as Dict, 'business.rentals.wizard.upload.intro'),
      get(fr as Dict, `${upload}.hintWithPhotos`),
      get(fr as Dict, `${upload}.minPhotosMany`),
    ] as string[];
    for (const s of frStrings) expect(s).not.toContain("'");
  });
});
