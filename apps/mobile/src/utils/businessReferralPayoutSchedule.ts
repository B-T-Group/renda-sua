export type BusinessReferralPayoutSchedule = {
  currency: string;
};

const CAD_SCHEDULE: BusinessReferralPayoutSchedule = { currency: 'CAD' };
const XAF_SCHEDULE: BusinessReferralPayoutSchedule = { currency: 'XAF' };

/** Illustrative example only. Actual earnings use Rendasua's net profit on each sale. */
export function referralEarningsExample(currency: string) {
  const xaf = currency === 'XAF';
  const sale = xaf ? 20000 : 50;
  const netProfit = xaf ? 1400 : 6;
  return { sale, netProfit, earn: Math.round(netProfit * 10) / 100 };
}

/** Prefer the agent's account country; fall back to the catalog market. */
export function payoutCountryCode(
  accountCountry: string | null | undefined,
  marketCountry: string | null | undefined
): string | undefined {
  const account = accountCountry?.trim().toUpperCase();
  if (account) return account;
  return marketCountry?.trim().toUpperCase() || undefined;
}

/** Currency used for illustrative referral earnings. */
export function businessReferralPayoutSchedule(
  countryCode: string | null | undefined
): BusinessReferralPayoutSchedule {
  const code = countryCode?.trim().toUpperCase();
  return code === 'CA' ? CAD_SCHEDULE : XAF_SCHEDULE;
}
