/** Pilot limits apply only while rentals_v1_pilot_enabled is on for the listing country. */

export const RENTALS_V1_PILOT_FLAG = 'rentals_v1_pilot_enabled';

export interface PilotWindow {
  start: Date;
  end: Date;
}

export function pilotUnitsAllowed(units: number): boolean {
  return Number.isFinite(units) && units === 1;
}

/** Touching windows form one stay. A gap is a second period. */
export function pilotPeriodIsContinuous(windows: PilotWindow[]): boolean {
  if (windows.length <= 1) return windows.length === 1;
  const sorted = [...windows].sort((a, b) => a.start.getTime() - b.start.getTime());
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].start.getTime() > sorted[i - 1].end.getTime()) return false;
  }
  return true;
}

export function takeHomeNeedsAck(mode: string | null | undefined, acknowledged: boolean): boolean {
  return mode === 'take_home' && acknowledged !== true;
}

/** Pilot bookings never carry a security deposit, even if the listing still stores one. */
export function pilotSecurityDeposit(pilotOn: boolean, deposit: number): number {
  if (pilotOn) return 0;
  return Number.isFinite(deposit) && deposit > 0 ? deposit : 0;
}

export function stripePilotClosed(pilotOn: boolean, stripeOpen: boolean, rail: string): boolean {
  return pilotOn && rail === 'stripe' && stripeOpen !== true;
}

/** Listing-country Stripe requests: open unless the pilot is on and Stripe v1 is off. */
export function stripeRequestsOpen(pilotOn: boolean, stripeOpen: boolean, rail: string): boolean {
  if (rail !== 'stripe') return false;
  return !stripePilotClosed(pilotOn, stripeOpen, rail);
}

export function feeEntityId(bookingNumber: string): string {
  return `fee:${bookingNumber}`;
}

/** A pending Mobile Money prompt older than this can be replaced. */
export function momoPendingIsFresh(createdAt: string | null | undefined, now = Date.now(), maxAgeMs = 5 * 60 * 1000): boolean {
  if (!createdAt) return true;
  const created = new Date(createdAt).getTime();
  if (!Number.isFinite(created)) return true;
  return now - created < maxAgeMs;
}

export function rentalContractNeedsWalletCredit(entityId: string | null | undefined): boolean {
  return !String(entityId ?? '').startsWith('fee:');
}
