import { useCallback, useMemo, useState } from 'react';
import { defaultPhoneCountry, toValidE164 } from '../utils/loginPhone';

/** Country + national number state shared by every web phone entry for codes. */
export function useLoginPhoneEntry(marketCountry?: string | null) {
  const [countryCode, setCountryCodeState] = useState(() =>
    defaultPhoneCountry(marketCountry)
  );
  const [nationalNumber, setNationalNumberState] = useState('');
  const [showError, setShowError] = useState(false);
  const e164 = useMemo(
    () => toValidE164(countryCode, nationalNumber),
    [countryCode, nationalNumber]
  );
  const setCountryCode = useCallback((next: string) => {
    setCountryCodeState(next);
    setShowError(false);
  }, []);
  const setNationalNumber = useCallback((next: string) => {
    setNationalNumberState(next);
    setShowError(false);
  }, []);
  const reset = useCallback(() => {
    setNationalNumberState('');
    setShowError(false);
  }, []);
  return {
    countryCode,
    setCountryCode,
    nationalNumber,
    setNationalNumber,
    e164,
    isValid: !!e164,
    showError,
    setShowError,
    reset,
  };
}
