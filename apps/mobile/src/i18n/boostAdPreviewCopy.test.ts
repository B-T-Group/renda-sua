import { describe, expect, it } from 'vitest';
import en from './locales/en.json';
import fr from './locales/fr.json';

const enAd = en.business.boosts.ad as Record<string, string>;
const frAd = fr.business.boosts.ad as Record<string, string>;

describe('boost ad preview copy', () => {
  it('has the live preview viewer strings in English and French', () => {
    expect(enAd.livePreviewTitle).toBe('Live ad on Meta');
    expect(enAd.openInBrowser).toBe('Open in browser');
    expect(enAd.openInNewTab).toBe('Open in new tab');
    expect(frAd.livePreviewTitle).toBe('Publicité en direct sur Meta');
    expect(frAd.openInBrowser).toBe('Ouvrir dans le navigateur');
    expect(frAd.openInNewTab).toBe('Ouvrir dans un nouvel onglet');
  });

  it('uses typographic apostrophes in the French ad copy', () => {
    for (const value of Object.values(frAd)) {
      if (typeof value === 'string') expect(value).not.toContain("'");
    }
  });
});
