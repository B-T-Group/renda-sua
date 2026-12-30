import { cityAreaOf, sameCatalogCity } from '../../common/same-region.util';
import { CatalogFixture, catalogPgEnabled } from './catalog-index.test-util';

type Place = {
  country: string;
  state: string;
  city: string;
  lat: number | null;
  lng: number | null;
};

const places: Place[] = [
  {
    country: 'CM',
    state: 'Littoral',
    city: 'Douala',
    lat: 4.0511,
    lng: 9.7679,
  },
  { country: 'CM', state: 'Littoral', city: 'Douala', lat: null, lng: null },
  {
    country: 'CM',
    state: 'Littoral',
    city: 'Akwa II',
    lat: 4.0421,
    lng: 9.7004,
  },
  { country: 'CM', state: 'Littoral', city: 'Akwa II', lat: null, lng: null },
  { country: 'CM', state: 'Littoral', city: 'Deido', lat: null, lng: null },
  { country: 'CM', state: 'Littoral', city: 'Bépanda', lat: null, lng: null },
  { country: 'CM', state: 'Littoral', city: 'PK 13', lat: null, lng: null },
  {
    country: 'CM',
    state: 'Littoral',
    city: 'Centre ville',
    lat: null,
    lng: null,
  },
  { country: 'CM', state: 'LT', city: 'Douala', lat: 0, lng: 0 },
  { country: 'CM', state: '', city: '', lat: 4.0511, lng: 9.7679 },
  { country: 'CM', state: 'Littoral', city: 'Douala', lat: 3.86, lng: 11.52 },
  {
    country: 'CM',
    state: 'Centre',
    city: 'Yaoundé',
    lat: 3.8617,
    lng: 11.5202,
  },
  { country: 'CM', state: 'Centre', city: 'Yaoundé', lat: null, lng: null },
  {
    country: 'CM',
    state: 'Centre',
    city: 'Centre ville',
    lat: 3.8651,
    lng: 11.5227,
  },
  {
    country: 'CM',
    state: 'Centre',
    city: 'Centre ville',
    lat: null,
    lng: null,
  },
  {
    country: 'CM',
    state: 'Centre',
    city: 'Quartier Bastos',
    lat: null,
    lng: null,
  },
  { country: 'CM', state: 'Centre', city: 'IVe', lat: null, lng: null },
  { country: 'CM', state: 'Centre', city: 'Mfoundi', lat: null, lng: null },
  {
    country: 'CM',
    state: 'Centre',
    city: 'Centre Administratif',
    lat: null,
    lng: null,
  },
  {
    country: 'CM',
    state: 'Région du Centre',
    city: 'Elig Belibi',
    lat: 3.8481,
    lng: 11.5021,
  },
  {
    country: 'CM',
    state: 'Centre Region',
    city: 'Ngola Ekele',
    lat: null,
    lng: null,
  },
  { country: 'CM', state: 'South', city: 'Kribi', lat: 2.94, lng: 9.91 },
  {
    country: 'CM',
    state: "Région de l'Ouest",
    city: 'Bafoussam',
    lat: 5.4767,
    lng: 10.4293,
  },
  {
    country: 'BJ',
    state: 'centre',
    city: 'Yaoundé',
    lat: 3.7827,
    lng: 11.5617,
  },
  {
    country: 'GA',
    state: 'Estuaire',
    city: 'Libreville',
    lat: 0.39,
    lng: 9.45,
  },
  { country: 'GA', state: 'Estuaire', city: 'Owendo', lat: 0.29, lng: 9.5 },
  {
    country: 'CA',
    state: 'Ontario',
    city: 'Scarborough',
    lat: 43.75,
    lng: -79.25,
  },
];

const origins: {
  lat: number;
  lng: number;
  country: string;
  state: string;
  city: string;
}[] = [
  {
    lat: 4.0495,
    lng: 9.7238,
    country: 'CM',
    state: 'Région du Littoral',
    city: 'Bépanda',
  },
  {
    lat: 4.05,
    lng: 9.74,
    country: 'CM',
    state: 'Littoral Region',
    city: 'Douala',
  },
  {
    lat: 3.8481,
    lng: 11.5021,
    country: 'CM',
    state: 'Centre Region',
    city: 'Elig Belibi',
  },
  {
    lat: 3.92,
    lng: 11.575,
    country: 'CM',
    state: 'Région du Centre',
    city: 'Yaoundé',
  },
  { lat: 2.94, lng: 9.91, country: 'CM', state: 'South', city: 'Kribi' },
  {
    lat: 0.39,
    lng: 9.45,
    country: 'GA',
    state: 'Estuaire',
    city: 'Libreville',
  },
];

(catalogPgEnabled() ? describe : describe.skip)(
  'catalog city area on Postgres',
  () => {
    jest.setTimeout(60_000);
    const f = new CatalogFixture();
    let sub: number;

    beforeAll(async () => {
      await f.start();
      sub = await f.category();
    });
    afterAll(async () => {
      await f.stop();
    });

    it('computes the same city area as the TypeScript helper', async () => {
      for (const p of places) {
        const [row] = await f.rows(
          'SELECT catalog_city_area($1, $2, $3, $4, $5) AS a',
          [p.country, p.state, p.city, p.lat, p.lng]
        );
        expect([p, row.a]).toEqual([
          p,
          cityAreaOf({ ...p, latitude: p.lat, longitude: p.lng }),
        ]);
      }
    });

    it('decides the same city as the TypeScript helper for every origin and store', async () => {
      for (const o of origins) {
        for (const p of places) {
          const [row] = await f.rows(
            'SELECT catalog_same_city($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) AS s',
            [
              o.country,
              o.state,
              o.city,
              o.lat,
              o.lng,
              p.country,
              p.state,
              p.city,
              p.lat,
              p.lng,
            ]
          );
          const want = sameCatalogCity(
            o,
            { lat: o.lat, lng: o.lng },
            { ...p, latitude: p.lat, longitude: p.lng }
          );
          expect([o.city, p, row.s]).toEqual([o.city, p, want]);
        }
      }
    });

    it('gives the distance bonus to neighbourhood-labelled Yaoundé stores and origins', async () => {
      const origin = {
        lat: 3.8481,
        lng: 11.5021,
        country: 'CM',
        state: 'Centre Region',
        city: 'Elig Belibi',
      };
      const hood = await f.store({
        country: 'CM',
        state: 'Centre',
        city: 'Centre ville',
        lat: 3.8651,
        lng: 11.5227,
      });
      const l = await f.listing(hood.location, sub);
      const douala = await f.store({
        country: 'CM',
        state: 'Littoral',
        city: 'Douala',
        lat: 4.05,
        lng: 9.74,
      });
      const rival = await f.listing(douala.location, sub);
      await f.sync();
      await f.rows(
        'UPDATE catalog_listings SET k_score = 0 WHERE country = $1',
        ['CM']
      );
      const set = (id: string, key: number) =>
        f.rows('UPDATE catalog_listings SET k_score = $2 WHERE id = $1', [
          id,
          -key,
        ]);
      const first = async () =>
        (
          await f.rows('SELECT result FROM catalog_page($1)', [
            { country: 'CM', origin, limit: 1, diversify: false },
          ])
        )[0].result.rows[0][0];
      // About 3 km away: bonus about 3.76 (up to 4). The Douala rival never gets a bonus.
      await set(l.id, 20e6);
      await set(rival.id, 20e6 + 3.5e6);
      expect(await first()).toBe(l.id);
      await set(rival.id, 20e6 + 4e6);
      expect(await first()).toBe(rival.id);
    });

    it('gives the distance bonus to Douala stores saved under a neighbourhood', async () => {
      const origin = {
        lat: 4.05,
        lng: 9.74,
        country: 'CM',
        state: 'Littoral Region',
        city: 'Douala',
      };
      const hood = await f.store({
        country: 'CM',
        state: 'Littoral',
        city: 'Akwa II',
        lat: 4.0421,
        lng: 9.7004,
      });
      const l = await f.listing(hood.location, sub);
      const other = await f.store({
        country: 'CM',
        state: 'South',
        city: 'Kribi',
        lat: 2.94,
        lng: 9.91,
      });
      const rival = await f.listing(other.location, sub);
      await f.sync();
      await f.rows(
        'UPDATE catalog_listings SET k_score = 0 WHERE country = $1',
        ['CM']
      );
      const set = (id: string, key: number) =>
        f.rows('UPDATE catalog_listings SET k_score = $2 WHERE id = $1', [
          id,
          -key,
        ]);
      const first = async () =>
        (
          await f.rows('SELECT result FROM catalog_page($1)', [
            { country: 'CM', origin, limit: 1, diversify: false },
          ])
        )[0].result.rows[0][0];
      await set(l.id, 20e6);
      await set(rival.id, 20e6 + 3.4e6);
      expect(await first()).toBe(l.id);
      await set(rival.id, 20e6 + 4e6);
      expect(await first()).toBe(rival.id);
    });
  }
);
