import {
  feeEntityId,
  momoPendingIsFresh,
  pilotPeriodIsContinuous,
  pilotSecurityDeposit,
  pilotUnitsAllowed,
  rentalContractNeedsWalletCredit,
  stripePilotClosed,
  stripeRequestsOpen,
  takeHomeNeedsAck,
} from './rental-v1-pilot.policy';

describe('rental v1 pilot policy', () => {
  it('allows one unit and rejects more', () => {
    expect(pilotUnitsAllowed(1)).toBe(true);
    expect(pilotUnitsAllowed(2)).toBe(false);
    expect(pilotUnitsAllowed(0)).toBe(false);
    expect(pilotUnitsAllowed(1.5)).toBe(false);
    expect(pilotUnitsAllowed(Number.NaN)).toBe(false);
  });

  it('drops a stored listing deposit while the pilot is on', () => {
    expect(pilotSecurityDeposit(true, 320)).toBe(0);
    expect(pilotSecurityDeposit(false, 320)).toBe(320);
    expect(pilotSecurityDeposit(false, 0)).toBe(0);
  });

  it('treats touching windows as one period', () => {
    const a = { start: new Date('2026-12-21T10:00:00Z'), end: new Date('2026-12-22T10:00:00Z') };
    const b = { start: new Date('2026-12-22T10:00:00Z'), end: new Date('2026-12-23T10:00:00Z') };
    const gap = { start: new Date('2026-12-24T10:00:00Z'), end: new Date('2026-12-25T10:00:00Z') };
    expect(pilotPeriodIsContinuous([a, b])).toBe(true);
    expect(pilotPeriodIsContinuous([a, gap])).toBe(false);
    expect(pilotPeriodIsContinuous([b, a])).toBe(true);
    expect(pilotPeriodIsContinuous([])).toBe(false);
    expect(pilotPeriodIsContinuous([a])).toBe(true);
  });

  it('closes new Stripe requests while the pilot is on and Stripe v1 is off', () => {
    expect(stripePilotClosed(true, false, 'stripe')).toBe(true);
    expect(stripePilotClosed(true, true, 'stripe')).toBe(false);
    expect(stripePilotClosed(true, false, 'mobile_money')).toBe(false);
  });

  it('opens Stripe requests from the listing rail and the country Stripe v1 flag', () => {
    expect(stripeRequestsOpen(true, false, 'stripe')).toBe(false);
    expect(stripeRequestsOpen(true, true, 'stripe')).toBe(true);
    expect(stripeRequestsOpen(false, false, 'stripe')).toBe(true);
    expect(stripeRequestsOpen(true, true, 'mobile_money')).toBe(false);
  });

  it('requires acknowledgement only for take-home', () => {
    expect(takeHomeNeedsAck('take_home', false)).toBe(true);
    expect(takeHomeNeedsAck('take_home', true)).toBe(false);
    expect(takeHomeNeedsAck('business_operated', false)).toBe(false);
  });

  it('names the reservation fee entity and skips wallet credit for contract captures', () => {
    expect(feeEntityId('RB-1')).toBe('fee:RB-1');
    expect(rentalContractNeedsWalletCredit('RB-1')).toBe(true);
    expect(rentalContractNeedsWalletCredit('fee:RB-1')).toBe(false);
  });

  it('treats a Mobile Money prompt older than five minutes as stale', () => {
    const now = Date.parse('2026-12-21T12:00:00Z');
    expect(momoPendingIsFresh('2026-12-21T11:56:00Z', now)).toBe(true);
    expect(momoPendingIsFresh('2026-12-21T11:54:00Z', now)).toBe(false);
    expect(momoPendingIsFresh('2026-12-21T11:55:00Z', now)).toBe(false);
    expect(momoPendingIsFresh(null, now)).toBe(true);
    expect(momoPendingIsFresh('not-a-date', now)).toBe(true);
  });

  it('credits the wallet for a contract capture and skips a fee entity', () => {
    expect(rentalContractNeedsWalletCredit(null)).toBe(true);
    expect(rentalContractNeedsWalletCredit('')).toBe(true);
    expect(rentalContractNeedsWalletCredit('fee:')).toBe(false);
  });
});
