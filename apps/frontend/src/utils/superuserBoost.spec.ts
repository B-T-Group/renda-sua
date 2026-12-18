import en from '../../public/locales/en.json';
import fr from '../../public/locales/fr.json';
import { boostKeys, boostScopeSuffix, boostTargetLocations, withBoostBusiness } from '../hooks/useBusinessBoosts';
import { boostOnBehalfBusinessId, boostScopeBusinessId, boostScopedPath } from './businessBoosts';

const BIZ = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

describe('superuser boost: API scope', () => {
  it('adds businessId only when a business is given', () => {
    expect(withBoostBusiness('/business-boosts/packages', null)).toBe('/business-boosts/packages');
    expect(withBoostBusiness('/business-boosts/packages', BIZ)).toBe('/business-boosts/packages?businessId=' + BIZ);
    expect(withBoostBusiness('/business-boosts?limit=30', BIZ)).toBe('/business-boosts?limit=30&businessId=' + BIZ);
  });

  it('keeps businessId on boost page paths', () => {
    expect(boostScopedPath('/business/boosts/new', null)).toBe('/business/boosts/new');
    expect(boostScopedPath('/business/boosts/new', BIZ)).toBe('/business/boosts/new?businessId=' + BIZ);
    expect(boostScopedPath('/business/boosts/new', BIZ, { boost: 'b1', step: 'pay' })).toBe(
      '/business/boosts/new?boost=b1&step=pay&businessId=' + BIZ
    );
  });

  it('maps target stores to the locations shape the boost pages read', () => {
    const rows = boostTargetLocations({
      id: BIZ,
      name: 'Blasong',
      locations: [
        {
          id: 'l1',
          name: 'Main',
          is_active: true,
          is_primary: true,
          location_type: 'store',
          city: 'Yaoundé',
          latitude: 3.8,
          longitude: 11.5,
          address: { city: null, state: null, country: 'CM', latitude: null, longitude: null },
        },
      ],
    });
    expect(rows).toEqual([
      { id: 'l1', name: 'Main', is_active: true, is_primary: true, address: { city: 'Yaoundé', latitude: 3.8, longitude: 11.5 } },
    ]);
  });
});

describe('superuser boost: cache keys and scope', () => {
  it('keeps each business in its own cache entries', () => {
    expect(boostScopeSuffix(null)).toBe('');
    expect(boostKeys.listFor(null)).toBe('boosts:list');
    expect(boostKeys.listFor(BIZ)).toBe('boosts:list:' + BIZ);
    expect(boostKeys.packagesFor(BIZ)).not.toBe(boostKeys.packagesFor(OTHER));
    expect(boostKeys.targetFor(BIZ)).not.toBe(boostKeys.targetFor(OTHER));
  });

  it('treats a boost of another business as on behalf, even without ?businessId=', () => {
    expect(boostScopeBusinessId('')).toBeNull();
    expect(boostOnBehalfBusinessId(BIZ, null, null)).toBe(BIZ);
    expect(boostOnBehalfBusinessId(null, OTHER, BIZ)).toBe(OTHER);
    expect(boostOnBehalfBusinessId(null, OTHER, null)).toBe(OTHER);
    expect(boostOnBehalfBusinessId(null, BIZ, BIZ.toUpperCase())).toBeNull();
  });
});

describe('boost price copy hides the Rendasua commission', () => {
  for (const [lang, locale] of [['en', en], ['fr', fr]] as const) {
    it(lang + ': no ad budget / fee / explanation keys, unspent hint without the fee sentence', () => {
      const boosts = (locale as unknown as { business: { boosts: { price: Record<string, string>; completed: { walletHint: string }; onBehalf: { banner: string }; create: { pay: { walletBusinessHint: string } } } } }).business.boosts;
      expect(Object.keys(boosts.price)).toEqual(['total']);
      expect(boosts.completed.walletHint).not.toMatch(/fee|frais/i);
      expect(boosts.onBehalf.banner).toContain('{{business}}');
      expect(boosts.create.pay.walletBusinessHint).toContain('{{business}}');
    });
  }
});
