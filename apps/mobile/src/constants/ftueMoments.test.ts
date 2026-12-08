import { describe, expect, it } from 'vitest';
import en from '../i18n/locales/en.json';
import fr from '../i18n/locales/fr.json';
import { FTUE_PREMIUM_COPY_KEYS, ROLE_MOMENT_IDS } from './ftueMoments';
import { ROLE_INTRO_SLIDES } from './roleIntro';

function lookup(dict: unknown, key: string): unknown {
  return key.split('.').reduce<unknown>(
    (node, part) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined),
    dict
  );
}

describe('intro moments', () => {
  it('every role slide has a live moment', () => {
    const ids = Object.values(ROLE_INTRO_SLIDES).flatMap((s) => s.map((x) => x.id));
    expect([...ROLE_MOMENT_IDS].sort()).toEqual([...ids].sort());
  });

  it('every new string exists in EN and FR', () => {
    for (const key of FTUE_PREMIUM_COPY_KEYS) {
      expect(typeof lookup(en, key), `en ${key}`).toBe('string');
      expect(typeof lookup(fr, key), `fr ${key}`).toBe('string');
    }
  });

  it('agent final card copy is exact', () => {
    expect(lookup(en, 'roleIntro.final.agent')).toBe('{{name}}, your first delivery is waiting');
    expect(lookup(fr, 'roleIntro.final.agent')).toBe('{{name}}, votre première livraison vous attend');
  });

  it('French questions use a non-breaking space before ?', () => {
    for (const k of ['storeName', 'city', 'firstName']) {
      expect(String(lookup(fr, `ftue.personalize.${k}.question`))).toMatch(/\u00a0\?$/);
    }
    expect(String(lookup(fr, 'ftue.personalize.storeName.question'))).toContain('s’appelle');
  });

  it('buyer-facing new copy avoids held/protected and agent pay', () => {
    const text = FTUE_PREMIUM_COPY_KEYS.filter((k) => !k.includes('agent') && !k.includes('firstName'))
      .flatMap((k) => [lookup(en, k), lookup(fr, k)])
      .join(' ')
      .toLowerCase();
    expect(text).not.toMatch(/\bheld\b|protected|protégé|bloqué/);
  });
});
