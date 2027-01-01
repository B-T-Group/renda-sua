import {
  priceBreakdownForMode as breakdown,
  type CommissionPricingMode,
} from './buyerPrice';
import { moneyParts, NBSP } from './money';
import { resolveCurrencyForCountry } from './resolveCurrencyForCountry';

const COUNTRY_ALIASES: Record<string, string> = {
  CAMEROON: 'CM',
  CAMEROUN: 'CM',
  GABON: 'GA',
  CANADA: 'CA',
  TOGO: 'TG',
  BENIN: 'BJ',
  "COTE D'IVOIRE": 'CI',
  "COTE D'IVOIRE (IVORY COAST)": 'CI',
  'IVORY COAST': 'CI',
  CONGO: 'CG',
  'REPUBLIC OF THE CONGO': 'CG',
  'REPUBLIC OF CONGO': 'CG',
  'CONGO-BRAZZAVILLE': 'CG',
  'DEMOCRATIC REPUBLIC OF THE CONGO': 'CD',
  'DEMOCRATIC REPUBLIC OF CONGO': 'CD',
  'DR CONGO': 'CD',
  DRC: 'CD',
  RDC: 'CD',
  'RDC CONGO': 'CD',
  SENEGAL: 'SN',
  SÉNÉGAL: 'SN',
  KENYA: 'KE',
  GHANA: 'GH',
  'UNITED KINGDOM': 'GB',
  UK: 'GB',
};

export function commissionCountryCode(country?: string | null): string | null {
  const raw = (country ?? '').trim().toUpperCase();
  return raw ? COUNTRY_ALIASES[raw] ?? raw : null;
}

export function commissionExampleCurrency(
  country?: string | null,
  currency?: string | null
): string {
  const explicit = (currency ?? '').trim().toUpperCase();
  if (explicit) return explicit;
  return resolveCurrencyForCountry(commissionCountryCode(country), []);
}

export function commissionExampleRate(
  rates:
    | { itemCommissionPercent: number; restaurantCommissionPercent: number }
    | null
    | undefined,
  isRestaurant?: boolean | null
): number | null {
  if (!rates) return null;
  const rate = isRestaurant
    ? rates.restaurantCommissionPercent
    : rates.itemCommissionPercent;
  return typeof rate === 'number' && Number.isFinite(rate) && rate >= 0
    ? rate
    : null;
}

function formatExampleMoney(
  amount: number,
  currency: string,
  language: string
): string {
  const parts = moneyParts(amount, currency, language);
  const fr = language.toLowerCase().startsWith('fr');
  const digits = Number.isInteger(amount)
    ? parts.amount.replace(/[.,]00$/, '')
    : parts.amount;
  const unit = currency === 'CAD' && fr ? '$' + NBSP + 'CA' : parts.unit;
  return (parts.negative ? '-' : '') + digits + NBSP + unit;
}

/** Display-only example before taxes; mirrors the backend pricing calculation. */
export function commissionExampleText(
  mode: CommissionPricingMode,
  rate: number | null | undefined,
  currency: string,
  language?: string | null
): string | null {
  if (rate == null || !Number.isFinite(rate) || rate < 0) return null;
  const cur = currency.trim().toUpperCase();
  const sample = ['XAF', 'XOF', 'FCFA', 'CDF'].includes(cur) ? 10000 : 100;
  const result = breakdown(sample, rate, cur, mode);
  if (!result) return null;
  const lang = language || 'en';
  const entered = formatExampleMoney(result.listedPrice, cur, lang);
  const buyer = formatExampleMoney(result.buyerPrice, cur, lang);
  const received = formatExampleMoney(result.merchantNet, cur, lang);
  const text = lang.toLowerCase().startsWith('fr')
    ? mode === 'included_in_price'
      ? `Vous fixez ${entered}. Le client voit ${buyer} et vous recevez ${received}.`
      : `Vous fixez ${entered} et recevez ${received}. Le client voit ${buyer}.`
    : mode === 'included_in_price'
    ? `You set ${entered}. The client sees ${buyer} and you receive ${received}.`
    : `You set ${entered} and receive ${received}. The client sees ${buyer}.`;
  return lang.toLowerCase().startsWith('fr')
    ? text
        .replace(/'/g, '’')
        .replace(
          /[ \u00A0]*([:?!])/g,
          (_match, punctuation: string) => NBSP + punctuation
        )
    : text;
}

export function formatCommissionRate(
  rate: number,
  language?: string | null
): string {
  const fr = Boolean(language?.toLowerCase().startsWith('fr'));
  return String(rate).replace('.', fr ? ',' : '.');
}
