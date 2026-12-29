import {
  cityAreaOf,
  sameCatalogCity,
  sameCityStateAndCountry,
  sameCountryAndState,
} from './same-region.util';

describe('sameCountryAndState', () => {
  it('matches the same country code and state, ignoring case and accents', () => {
    expect(
      sameCountryAndState(
        { country: 'CM', state: 'Littoral' },
        { country: 'cm', state: 'Littoral' }
      )
    ).toBe(true);
    expect(
      sameCountryAndState(
        { country: 'CA', state: 'Québec' },
        { country: 'CA', state: 'Quebec' }
      )
    ).toBe(true);
  });

  it('matches a French region label with the stored state name', () => {
    expect(
      sameCityStateAndCountry(
        { country: 'CM', state: 'Région du Centre', city: 'Yaoundé' },
        { country: 'CM', state: 'Centre', city: 'Yaoundé' }
      )
    ).toBe(true);
  });

  it('treats a trailing region or province label as the same state', () => {
    expect(
      sameCountryAndState(
        { country: 'CM', state: 'Littoral' },
        { country: 'CM', state: 'Littoral Region' }
      )
    ).toBe(true);
  });

  it('rejects a different country or a different state', () => {
    expect(
      sameCountryAndState(
        { country: 'CA', state: 'Ontario' },
        { country: 'CM', state: 'Littoral' }
      )
    ).toBe(false);
    expect(
      sameCountryAndState(
        { country: 'CM', state: 'Littoral' },
        { country: 'CM', state: 'Centre' }
      )
    ).toBe(false);
  });

  it('matches the same city after accents and a city label are ignored', () => {
    expect(
      sameCityStateAndCountry(
        { country: 'CM', state: 'Littoral', city: 'Douala' },
        { country: 'CM', state: 'Littoral Region', city: 'Douala City' }
      )
    ).toBe(true);
    expect(
      sameCityStateAndCountry(
        { country: 'CM', state: 'Centre', city: 'Yaoundé' },
        { country: 'cm', state: 'Centre', city: 'Yaounde' }
      )
    ).toBe(true);
  });

  it('rejects a different city or a missing city', () => {
    expect(
      sameCityStateAndCountry(
        { country: 'CM', state: 'Littoral', city: 'Douala' },
        { country: 'CM', state: 'Littoral', city: 'Nkongsamba' }
      )
    ).toBe(false);
    expect(
      sameCityStateAndCountry(
        { country: 'CM', state: 'Littoral', city: 'Douala' },
        { country: 'CM', state: 'Littoral' }
      )
    ).toBe(false);
  });

  it('rejects a missing country or state', () => {
    expect(
      sameCountryAndState(
        { country: 'CM', state: '' },
        { country: 'CM', state: 'Littoral' }
      )
    ).toBe(false);
    expect(
      sameCountryAndState(
        { country: '', state: 'Littoral' },
        { country: 'CM', state: 'Littoral' }
      )
    ).toBe(false);
  });
});

describe('sameCatalogCity (Douala and Yaoundé areas)', () => {
  const doualaOrigin = { lat: 4.0495, lng: 9.7238 };
  const yaoundeOrigin = { lat: 3.8481, lng: 11.5021 };
  const shopperDouala = {
    country: 'CM',
    state: 'Région du Littoral',
    city: 'Bépanda',
  };
  const shopperYaounde = {
    country: 'CM',
    state: 'Centre Region',
    city: 'Elig Belibi',
  };

  it('maps Douala neighbourhoods saved as the city to Douala', () => {
    for (const city of [
      'Akwa I',
      'Akwa II',
      'Akwa Nord',
      'Deido',
      'New Deido',
      'Bepanda',
      'Makepe Missoke',
      'Bonabéri',
      'Bassa',
      'New Bell',
      'Cite des Palmiers',
      'Yassa',
      'Bonapriso',
      'Bonanjo',
      'Bali',
      'Logbaba',
      'Ndokoti',
      'PK 13',
      'pk14',
    ]) {
      expect(cityAreaOf({ country: 'CM', state: 'Littoral', city })).toBe(
        'douala'
      );
    }
  });

  it('maps Yaoundé neighbourhoods saved as the city to Yaoundé', () => {
    for (const city of [
      'Quartier Bastos',
      'Quartier du Lac',
      'Mvan',
      'Biyem-Assi',
      'Essos',
      'Mvog-Mbi',
      'Nlongkak',
      'Etoudi',
      'Omnisport',
      'Emana',
      'Mfoundi',
      'Ngola Ekele',
      'Ekélé',
      'Elig Belibi',
      'Melen',
      'Nkol Ewe',
    ]) {
      expect(cityAreaOf({ country: 'CM', state: 'Centre', city })).toBe(
        'yaounde'
      );
    }
  });

  it('uses the state for names shared by both cities', () => {
    expect(
      cityAreaOf({ country: 'CM', state: 'Centre', city: 'Centre ville' })
    ).toBe('yaounde');
    expect(
      cityAreaOf({ country: 'CM', state: 'Littoral', city: 'Centre ville' })
    ).toBe('douala');
    expect(cityAreaOf({ country: 'CM', state: 'Centre', city: 'IVe' })).toBe(
      'yaounde'
    );
    expect(
      cityAreaOf({ country: 'CM', state: 'Ouest', city: 'Centre ville' })
    ).toBeNull();
  });

  it('leaves other cities and countries alone', () => {
    expect(
      cityAreaOf({ country: 'CM', state: 'South', city: 'Kribi' })
    ).toBeNull();
    expect(
      cityAreaOf({
        country: 'CM',
        state: "Région de l'Ouest",
        city: 'Bafoussam',
      })
    ).toBeNull();
    expect(
      cityAreaOf({ country: 'BJ', state: 'centre', city: 'Yaoundé' })
    ).toBeNull();
    expect(
      cityAreaOf({ country: 'CA', state: 'Ontario', city: 'Akwa' })
    ).toBeNull();
  });

  it('prefers coordinates when they place the store inside a city area', () => {
    // Saved as "Centre ville" with no state hint, but located in Yaoundé.
    expect(
      cityAreaOf({
        country: 'CM',
        state: '',
        city: '',
        latitude: 3.8651,
        longitude: 11.5227,
      })
    ).toBe('yaounde');
    // Text says Douala but the point is in Yaoundé: the point wins.
    expect(
      cityAreaOf({
        country: 'CM',
        state: 'Littoral',
        city: 'Douala',
        latitude: '3.86',
        longitude: '11.52',
      })
    ).toBe('yaounde');
    // 0,0 is a placeholder, so the text decides.
    expect(
      cityAreaOf({
        country: 'CM',
        state: 'LT',
        city: 'Douala',
        latitude: 0,
        longitude: 0,
      })
    ).toBe('douala');
  });

  it('gives a Douala shopper whose origin resolves to a neighbourhood the bonus for Douala stores', () => {
    expect(
      sameCatalogCity(shopperDouala, doualaOrigin, {
        country: 'CM',
        state: 'Littoral',
        city: 'Douala',
      })
    ).toBe(true);
    expect(
      sameCatalogCity(shopperDouala, doualaOrigin, {
        country: 'CM',
        state: 'Littoral',
        city: 'Deido',
        latitude: 4.0681,
        longitude: 9.7107,
      })
    ).toBe(true);
  });

  it('gives a Yaoundé shopper whose origin resolves to a neighbourhood the bonus for Yaoundé stores', () => {
    expect(
      sameCatalogCity(shopperYaounde, yaoundeOrigin, {
        country: 'CM',
        state: 'Centre',
        city: 'Yaoundé',
      })
    ).toBe(true);
    expect(
      sameCatalogCity(shopperYaounde, yaoundeOrigin, {
        country: 'CM',
        state: 'Centre',
        city: 'Centre ville',
      })
    ).toBe(true);
    expect(
      sameCatalogCity(shopperYaounde, yaoundeOrigin, {
        country: 'CM',
        state: 'Centre',
        city: 'Quartier Bastos',
        latitude: 3.8848,
        longitude: 11.5189,
      })
    ).toBe(true);
  });

  it('matches stores that saved a neighbourhood as the city for a shopper in the parent city', () => {
    const shopper = { country: 'CM', state: 'Littoral Region', city: 'Douala' };
    expect(
      sameCatalogCity(
        shopper,
        { lat: 4.05, lng: 9.74 },
        { country: 'CM', state: 'Littoral', city: 'Akwa II' }
      )
    ).toBe(true);
    expect(
      sameCatalogCity(
        shopper,
        { lat: 4.05, lng: 9.74 },
        { country: 'CM', state: 'Littoral', city: 'Deido' }
      )
    ).toBe(true);
  });

  it('keeps Douala and Yaoundé apart and still requires the same country', () => {
    expect(
      sameCatalogCity(shopperDouala, doualaOrigin, {
        country: 'CM',
        state: 'Centre',
        city: 'Yaoundé',
        latitude: 3.86,
        longitude: 11.52,
      })
    ).toBe(false);
    expect(
      sameCatalogCity(shopperYaounde, yaoundeOrigin, {
        country: 'CM',
        state: 'Littoral',
        city: 'Douala',
        latitude: 4.05,
        longitude: 9.74,
      })
    ).toBe(false);
    expect(
      sameCatalogCity(shopperYaounde, yaoundeOrigin, {
        country: 'BJ',
        state: 'centre',
        city: 'Yaoundé',
        latitude: 3.7827,
        longitude: 11.5617,
      })
    ).toBe(false);
  });

  it('includes a store with coordinates in the city but a deleted address (blank city and state)', () => {
    expect(
      sameCatalogCity(shopperDouala, doualaOrigin, {
        country: 'CM',
        state: '',
        city: '',
        latitude: 4.0511,
        longitude: 9.7679,
      })
    ).toBe(true);
  });

  it('falls back to the old city, state and country rule outside Douala and Yaoundé', () => {
    const kribi = { lat: 2.94, lng: 9.91 };
    expect(
      sameCatalogCity({ country: 'CM', state: 'South', city: 'Kribi' }, kribi, {
        country: 'CM',
        state: 'South',
        city: 'kribi ',
      })
    ).toBe(true);
    expect(
      sameCatalogCity({ country: 'CM', state: 'South', city: 'Kribi' }, kribi, {
        country: 'CM',
        state: 'Littoral',
        city: 'Douala',
      })
    ).toBe(false);
    expect(
      sameCatalogCity(
        { country: 'GA', state: 'Estuaire', city: 'Libreville' },
        { lat: 0.39, lng: 9.45 },
        { country: 'GA', state: 'Estuaire Province', city: 'Libreville' }
      )
    ).toBe(true);
    expect(
      sameCatalogCity(
        { country: 'GA', state: 'Estuaire', city: 'Libreville' },
        { lat: 0.39, lng: 9.45 },
        { country: 'GA', state: 'Estuaire', city: 'Owendo' }
      )
    ).toBe(false);
  });
});
