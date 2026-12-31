import { isAfricanMarketCountry } from '../constants/marketCountries';

/** Hide postal codes for African markets whose country config does not require them. */
export function hideSignupPostalCode(
  country: string | null | undefined,
  config?: { postalCodeRequired?: boolean; marketRegion?: 'africa' | 'other' }
): boolean {
  const code = (country || '').trim().toUpperCase();
  if (code === 'CA' || config?.postalCodeRequired) return false;
  if (config?.marketRegion) return config.marketRegion === 'africa';
  // Senegal is also offered in some signup country lists.
  return code === 'SN' || isAfricanMarketCountry(code);
}

export function signupAddressCopy(fr: boolean) {
  return fr
    ? {
        denied: 'L’accès à votre position est désactivé. Vous pouvez saisir votre adresse manuellement.',
        failed: 'Impossible de trouver votre position. Réessayez ou saisissez votre adresse manuellement.',
        countryMismatch:
          'Cette position se trouve dans un autre pays. Saisissez l’adresse de votre boutique ou revenez en arrière pour changer de pays.',
      }
    : {
        denied: 'Location access is off. You can enter your address manually.',
        failed: 'Could not find your location. Try again or enter your address manually.',
        countryMismatch:
          'This location is in another country. Enter your store address or go back to change the country.',
      };
}
