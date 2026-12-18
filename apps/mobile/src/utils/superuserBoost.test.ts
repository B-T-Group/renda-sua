import { describe, expect, it, vi } from 'vitest';
import en from '../i18n/locales/en.json';
import fr from '../i18n/locales/fr.json';

vi.mock('../services/apiClient', () => ({ apiRequest: vi.fn(async () => ({ success: true, data: [] })) }));

import { apiRequest } from '../services/apiClient';
import { businessBoostsApi, withBoostBusiness } from '../services/businessBoostsApi';
import { boostKeys, boostScopeSuffix } from '../hooks/business/useBusinessBoosts';
import { boostOnBehalfBusinessId, boostScopeBusinessId } from './businessBoosts';

const BIZ = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

describe('superuser boost: API scope', () => {
  it('adds businessId only when a business is given', () => {
    expect(withBoostBusiness('/business-boosts/packages', null)).toBe('/business-boosts/packages');
    expect(withBoostBusiness('/business-boosts/packages', '  ')).toBe('/business-boosts/packages');
    expect(withBoostBusiness('/business-boosts/packages', BIZ)).toBe('/business-boosts/packages?businessId=' + BIZ);
    expect(withBoostBusiness('/business-boosts?limit=30', BIZ)).toBe('/business-boosts?limit=30&businessId=' + BIZ);
  });

  it('scopes packages, list, catalog preview and target to the business', async () => {
    const req = vi.mocked(apiRequest);
    req.mockClear();
    await businessBoostsApi.packages(BIZ);
    await businessBoostsApi.list(30, BIZ);
    await businessBoostsApi.catalogPreview(BIZ);
    await businessBoostsApi.target(BIZ);
    await businessBoostsApi.packages();
    expect(req.mock.calls.map((c) => c[0])).toEqual([
      '/business-boosts/packages?businessId=' + BIZ,
      '/business-boosts?limit=30&businessId=' + BIZ,
      '/business-boosts/catalog-preview?businessId=' + BIZ,
      '/business-boosts/target?businessId=' + BIZ,
      '/business-boosts/packages',
    ]);
  });

  it('sends businessId in the create body only when boosting another business', async () => {
    const req = vi.mocked(apiRequest);
    req.mockClear();
    await businessBoostsApi.create({ businessId: BIZ, businessLocationId: 'loc', packageId: 'boost_7d' });
    expect(JSON.parse((req.mock.calls[0][1] as { body: string }).body)).toMatchObject({ businessId: BIZ, businessLocationId: 'loc' });
  });
});

describe('superuser boost: cache keys and scope', () => {
  it('keeps each business in its own cache entries', () => {
    expect(boostScopeSuffix(null)).toBe('');
    expect(boostKeys.listFor(null)).toBe('boosts:list');
    expect(boostKeys.listFor(BIZ)).toBe('boosts:list:' + BIZ);
    expect(boostKeys.listFor(BIZ.toUpperCase())).toBe(boostKeys.listFor(BIZ));
    expect(boostKeys.packagesFor(BIZ)).not.toBe(boostKeys.packagesFor(OTHER));
    expect(boostKeys.catalogPreviewFor(BIZ)).not.toBe(boostKeys.catalogPreviewFor(null));
    expect(boostKeys.targetFor(BIZ)).not.toBe(boostKeys.targetFor(OTHER));
  });

  it('reads the business a screen was opened for', () => {
    expect(boostScopeBusinessId(undefined)).toBeNull();
    expect(boostScopeBusinessId('  ')).toBeNull();
    expect(boostScopeBusinessId(' ' + BIZ + ' ')).toBe(BIZ);
  });

  it('treats a boost of another business as on behalf, even without a route scope', () => {
    expect(boostOnBehalfBusinessId(BIZ, null, null)).toBe(BIZ);
    expect(boostOnBehalfBusinessId(null, OTHER, BIZ)).toBe(OTHER);
    expect(boostOnBehalfBusinessId(null, OTHER, null)).toBe(OTHER);
    expect(boostOnBehalfBusinessId(null, BIZ, BIZ.toUpperCase())).toBeNull();
    expect(boostOnBehalfBusinessId(null, null, BIZ)).toBeNull();
  });
});

describe('boost price copy hides the Rendasua commission', () => {
  for (const [lang, locale] of [['en', en], ['fr', fr]] as const) {
    it(lang + ': no ad budget / fee / explanation keys, unspent hint without the fee sentence', () => {
      const boosts = (locale as unknown as { business: { boosts: { price: Record<string, string>; completed: { walletHint: string }; onBehalf: { banner: string }; create: { pay: { walletBusinessHint: string } } } } }).business.boosts;
      expect(Object.keys(boosts.price)).toEqual(['total']);
      expect(boosts.completed.walletHint).not.toMatch(/fee|frais/i);
      expect(boosts.completed.walletHint).toContain('{{amount}}');
      expect(boosts.onBehalf.banner).toContain('{{business}}');
      expect(boosts.create.pay.walletBusinessHint).toContain('{{business}}');
    });
  }
});
