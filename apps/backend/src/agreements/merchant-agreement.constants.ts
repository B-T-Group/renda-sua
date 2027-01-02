export const MERCHANT_AGREEMENT_VERSION = '2026-12-3';

/** HTML template basename (without locale suffix / extension). */
export const MERCHANT_AGREEMENT_TEMPLATE = 'merchant-partnership-agreement-v2';

/** Cameroon-only variant of the v2 agreement (Samuel, 2027-01-02). */
export const MERCHANT_AGREEMENT_CM_VERSION = '2027-01-1-cm';
export const MERCHANT_AGREEMENT_CM_TEMPLATE =
  'merchant-partnership-agreement-v2-cm';

export function merchantAgreementForCountry(
  country: string | null | undefined
): {
  version: string;
  template: string;
} {
  const code = (country ?? '').trim().toUpperCase();
  if (
    code === 'CM' ||
    code === 'CMR' ||
    code === 'CAMEROON' ||
    code === 'CAMEROUN'
  ) {
    return {
      version: MERCHANT_AGREEMENT_CM_VERSION,
      template: MERCHANT_AGREEMENT_CM_TEMPLATE,
    };
  }
  return {
    version: MERCHANT_AGREEMENT_VERSION,
    template: MERCHANT_AGREEMENT_TEMPLATE,
  };
}

/** Signed documents follow the version recorded at acceptance. */
export function merchantAgreementTemplateForVersion(
  version: string | null | undefined
): string {
  return version === MERCHANT_AGREEMENT_CM_VERSION
    ? MERCHANT_AGREEMENT_CM_TEMPLATE
    : MERCHANT_AGREEMENT_TEMPLATE;
}
