// Size units enum matching the database size_units_enum
export const SIZE_UNITS = ['cm', 'm', 'inch', 'ft', 'mm'] as const;
export type SizeUnit = (typeof SIZE_UNITS)[number];

// Weight units enum matching the database weight_units_enum
export const WEIGHT_UNITS = ['g', 'kg', 'lb', 'oz'] as const;
export type WeightUnit = (typeof WEIGHT_UNITS)[number];

// Currency options (prefer business-country lock in item/rental forms)
export const CURRENCIES = [
  'CAD',
  'USD',
  'EUR',
  'GBP',
  'XAF',
  'XOF',
  'PHP',
  'KES',
  'GHS',
  'CDF',
  'NGN',
] as const;
export type Currency = (typeof CURRENCIES)[number];
