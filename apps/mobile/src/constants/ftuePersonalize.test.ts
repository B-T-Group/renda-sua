import { describe, expect, it } from 'vitest';
import {
  PERSONALIZE_MAX_LENGTH,
  citySuggestionsFor,
  cleanPersonalValue,
  countryForCity,
  formatSampleFcfa,
  initialOf,
  personalizeKindFor,
  personalizeRequiresValue,
  storeDisplayName,
} from './ftuePersonalize';

describe('personalizeKindFor', () => {
  it('maps each pre-signup choice to one question', () => {
    expect(personalizeKindFor('sell')).toBe('storeName');
    expect(personalizeKindFor('restaurant')).toBe('storeName');
    expect(personalizeKindFor('rent')).toBe('storeName');
    expect(personalizeKindFor('buy')).toBe('city');
    expect(personalizeKindFor('deliver')).toBe('firstName');
    expect(personalizeKindFor('explore')).toBeNull();
  });

  it('only lets shoppers continue without an answer', () => {
    expect(personalizeRequiresValue('city')).toBe(false);
    expect(personalizeRequiresValue('storeName')).toBe(true);
    expect(personalizeRequiresValue('firstName')).toBe(true);
  });
});

describe('cleanPersonalValue', () => {
  it('trims and collapses whitespace', () => {
    expect(cleanPersonalValue('  Mama   Ngono ')).toBe('Mama Ngono');
    expect(cleanPersonalValue(undefined)).toBe('');
  });

  it('caps the length', () => {
    expect(cleanPersonalValue('x'.repeat(80))).toHaveLength(PERSONALIZE_MAX_LENGTH);
  });
});

describe('storeDisplayName (Chez handling)', () => {
  it('drops a leading Chez in any case so we never show "Chez Chez"', () => {
    expect(storeDisplayName('Chez Mama Ngono')).toBe('Mama Ngono');
    expect(storeDisplayName('chez  Ali')).toBe('Ali');
    expect(storeDisplayName('CHEZ Fifi')).toBe('Fifi');
  });

  it('keeps names that only contain chez elsewhere', () => {
    expect(storeDisplayName('Boutique Chez Nous')).toBe('Boutique Chez Nous');
    expect(storeDisplayName('Chezaro')).toBe('Chezaro');
  });

  it('returns empty for blank or "Chez" alone', () => {
    expect(storeDisplayName('   ')).toBe('');
    expect(storeDisplayName('Chez')).toBe('Chez');
  });
});

describe('initialOf', () => {
  it('upper-cases the first letter, with a fallback', () => {
    expect(initialOf('marie', 'A')).toBe('M');
    expect(initialOf('  ', 'A')).toBe('A');
    expect(initialOf('élise', 'A')).toBe('É');
  });
});

describe('cities', () => {
  it('suggests cities for the device market, Cameroon by default', () => {
    expect(citySuggestionsFor('TG')[0]).toBe('Lomé');
    expect(citySuggestionsFor('zz')).toEqual(citySuggestionsFor('CM'));
    expect(citySuggestionsFor(null)[0]).toBe('Douala');
  });

  it('maps known cities to their country, ignoring accents and case', () => {
    expect(countryForCity('Douala')).toBe('CM');
    expect(countryForCity('yaounde')).toBe('CM');
    expect(countryForCity('LOMÉ')).toBe('TG');
    expect(countryForCity(' pointe  noire ')).toBe('CG');
    expect(countryForCity('Montreal')).toBe('CA');
    expect(countryForCity('Atlantis')).toBeNull();
    expect(countryForCity('')).toBeNull();
  });
});

describe('formatSampleFcfa', () => {
  it('puts FCFA after the amount with a non-breaking space', () => {
    expect(formatSampleFcfa(15000, 'en')).toBe('15,000\u00a0FCFA');
    expect(formatSampleFcfa(15000, 'fr')).toBe('15\u00a0000\u00a0FCFA');
    expect(formatSampleFcfa(1500, 'fr-CM')).toBe('1\u00a0500\u00a0FCFA');
    expect(formatSampleFcfa(500, 'en')).toBe('500\u00a0FCFA');
  });
});
