import { readFileSync } from 'fs';
import { join } from 'path';
import {
  MERCHANT_AGREEMENT_TEMPLATE,
  MERCHANT_AGREEMENT_VERSION,
} from './merchant-agreement.constants';

describe('merchant agreement version and EN/FR templates', () => {
  it('is bumped to 2026-12-3 for commission included by default on new locations', () => {
    expect(MERCHANT_AGREEMENT_VERSION).toBe('2026-12-3');
  });

  it.each(['en', 'fr'])(
    '%s template uses dynamic itemCommission & restaurantCommission and removes Premium/Elite tiers',
    (locale) => {
      const html = readFileSync(
        join(__dirname, `${MERCHANT_AGREEMENT_TEMPLATE}.${locale}.html`),
        'utf8'
      );
      expect(html).toContain('{{itemCommission}}');
      expect(html).toContain('{{restaurantCommission}}');
      expect(html).not.toContain('{{premiumCommission}}');
      expect(html).not.toContain('{{eliteCommission}}');
      expect(html).not.toContain('{{standardCommission}}');
      expect(html).not.toMatch(/Premium|Élite|Elite/);
    }
  );
});

describe('merchant agreement commission pricing models', () => {
  const load = (locale: string) =>
    readFileSync(
      join(__dirname, MERCHANT_AGREEMENT_TEMPLATE + '.' + locale + '.html'),
      'utf8'
    );

  const cases = {
    en: [
      "Commission added on top of the Merchant's price.",
      "Commission included in the Merchant's listed price (default).",
      "By default, for new business locations, commission is included in the Merchant's listed price.",
      "The client sees the listed price plus Rendasua's commission as the item price",
      "the Merchant receives 100% of the Merchant's listed price",
      "Commission included in the Merchant's listed price (default).",
      'Rendasua deducts its applicable commission directly from the listed price',
      'The Merchant receives the listed price minus that commission.',
      'configured separately for each business location',
      'during onboarding or when creating a business location',
      'The business owner may change the model in the location settings.',
      'applies only to new orders',
      'existing listed prices remain unchanged',
      'orders already placed retain the commission pricing model recorded for them at checkout',
      'Commission rates are configurable per market',
      '5% for restaurant sales, 7% for non-restaurant item sales in African markets, and 12% for non-restaurant item sales in Canada',
      'do not apply to vehicle or equipment rentals',
    ],
    fr: [
      'Commission ajoutée au prix du Marchand.',
      'Commission incluse dans le prix fixé par le Marchand (par défaut).',
      'Par défaut, pour les nouveaux points de vente, la commission est incluse dans le prix fixé par le Marchand.',
      'le prix fixé par le Marchand auquel s’ajoute la commission de Rendasua',
      'le Marchand reçoit 100 % du prix qu’il a fixé',
      'Commission incluse dans le prix fixé par le Marchand (par défaut).',
      'Rendasua déduit directement sa commission applicable du prix fixé par le Marchand',
      'Le Marchand reçoit le prix qu’il a fixé, moins cette commission.',
      'configuré séparément pour chaque point de vente',
      'lors de son inscription ou lors de la création du point de vente',
      'Le propriétaire de l’entreprise peut modifier le modèle dans les paramètres du point de vente.',
      's’applique uniquement aux nouvelles commandes',
      'Les prix déjà fixés par le Marchand restent inchangés',
      'les commandes déjà passées conservent le modèle de tarification de la commission',
      'Les taux de commission sont configurables par marché',
      '5 % pour les ventes de restauration, de 7 % pour les ventes d’articles hors restauration sur les marchés africains et de 12 % pour les ventes d’articles hors restauration au Canada',
      'ne s’appliquent pas aux locations de véhicules ou d’équipements',
    ],
  } as const;

  it.each(['en', 'fr'] as const)(
    '%s template documents both models and the switching rules',
    (locale) => {
      const html = load(locale);
      for (const text of cases[locale]) {
        expect(html).toContain(text);
      }
      expect(html).not.toMatch(
        /Flat markup|Majoration fixe|first 150|150 first|150 premiers|150 premières|launch campaign|campagne de lancement/i
      );
    }
  );

  it('uses typographic apostrophes in the French commission pricing section', () => {
    const html = load('fr');
    const start = html.indexOf('<h2>3.1');
    const end = html.indexOf('<h2>4.');
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    expect(html.slice(start, end)).not.toContain("'");
  });

  it('uses the same placeholders in English and French', () => {
    const placeholders = (locale: string) =>
      Array.from(new Set(load(locale).match(/\{\{[^}]+\}\}/g) ?? [])).sort();
    expect(placeholders('fr')).toEqual(placeholders('en'));
  });
});
