import { randomUUID } from 'crypto';
import { reservationFeeFor } from './reservation-fee/reservation-fee.policy';

export interface ReservePathInput {
  rail: string;
  pilot: boolean;
  chargeAtPickup: boolean;
  feeEnabled: boolean | null | undefined;
  total: number;
}

export interface ReservePathTerms {
  cardPath: boolean;
  fee: number;
  feeRef: string | null;
}

/** Card pickup and fee are decided once, from the listing country rail and flags. */
export function reservePathTerms(input: ReservePathInput, feeRef = randomUUID()): ReservePathTerms {
  const cardPath = input.rail === 'stripe' && (input.pilot || input.chargeAtPickup);
  const feeApplies = !input.pilot && (input.rail !== 'stripe' || cardPath);
  const fee = feeApplies
    ? reservationFeeFor({ enabled: input.feeEnabled, total: input.total, rail: input.rail })
    : 0;
  return { cardPath, fee, feeRef: fee > 0 ? feeRef : null };
}
