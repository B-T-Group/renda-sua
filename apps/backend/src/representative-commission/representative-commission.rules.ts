import {
  computeReferralCommission,
  roundReferralAmount,
} from './rendasua-net-profit';

export interface CommissionGridTier {
  minMonthlySales: number;
  maxMonthlySales: number | null;
  bonusPercent: number;
}

export interface CommissionGrid {
  currency: string;
  basePercent: number;
  capPercent: number;
  holdPercent: number;
  holdDays: number;
  registrationTarget: number;
  objectiveThresholdPercent: number;
  activationAmount: number;
  tiers: CommissionGridTier[];
}

export interface StatementInput {
  eligible: number;
  gmv: number;
  registrations: number;
  activationCount: number;
  fastStartEarned: number;
  quarterlyEarned: number;
  grid: CommissionGrid;
}

export interface StatementMath {
  objectiveMet: boolean;
  growthPercent: number;
  baseAmount: number;
  growthAmount: number;
  activationEarned: number;
  activationPaid: number;
  fastStartEarned: number;
  fastStartPaid: number;
  quarterlyEarned: number;
  quarterlyPaid: number;
  inCapTotal: number;
  payableAmount: number;
  holdAmount: number;
}

export function roundGridAmount(amount: number, currency: string): number {
  return roundReferralAmount(amount, currency);
}

export function uncollectedDeliveryAmount(input: {
  deliveryFeeWaived: boolean;
  baseDeliveryFee: number;
  perKmDeliveryFee: number;
  firstOrderDiscount: number;
}): number {
  if (input.deliveryFeeWaived) {
    return Math.max(0, input.baseDeliveryFee + input.perKmDeliveryFee);
  }
  return Math.max(0, input.firstOrderDiscount);
}

export function growthBonusPercent(
  gmv: number,
  tiers: CommissionGridTier[]
): number {
  const match = [...tiers]
    .sort((a, b) => a.minMonthlySales - b.minMonthlySales)
    .filter((tier) => inTier(gmv, tier))
    .pop();
  return match?.bonusPercent ?? 0;
}

export function registrationsNeeded(
  grid: Pick<CommissionGrid, 'registrationTarget' | 'objectiveThresholdPercent'>
): number {
  return Math.ceil(
    (grid.registrationTarget * grid.objectiveThresholdPercent) / 100
  );
}

export function registrationsMeetObjective(
  registrations: number,
  grid: Pick<CommissionGrid, 'registrationTarget' | 'objectiveThresholdPercent'>
): boolean {
  return registrations >= registrationsNeeded(grid);
}

export function month3WeeklyPace(salesInWindow: number): number {
  return (salesInWindow * 7) / 30;
}

/** New and still-open statements pay only a flat 10% of net profit. */
export function computeStatement(input: StatementInput): StatementMath {
  const met = registrationsMeetObjective(input.registrations, input.grid);
  const currency = input.grid.currency;
  const base = computeReferralCommission({
    itemCommission: input.eligible,
    currency,
  });
  const hold = percentOf(base, input.grid.holdPercent, currency);
  return {
    objectiveMet: met,
    growthPercent: 0,
    baseAmount: base,
    growthAmount: 0,
    activationEarned: 0,
    activationPaid: 0,
    fastStartEarned: 0,
    fastStartPaid: 0,
    quarterlyEarned: 0,
    quarterlyPaid: 0,
    inCapTotal: base,
    holdAmount: hold,
    payableAmount: roundGridAmount(base - hold, currency),
  };
}

function inTier(gmv: number, tier: CommissionGridTier): boolean {
  if (gmv < tier.minMonthlySales) return false;
  return tier.maxMonthlySales == null || gmv <= tier.maxMonthlySales;
}

function percentOf(amount: number, percent: number, currency: string): number {
  if (amount <= 0 || percent <= 0) return 0;
  return roundGridAmount((amount * percent) / 100, currency);
}
