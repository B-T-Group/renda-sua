import { computeRendasuaNetProfit } from './rendasua-net-profit';
import {
  computeStatement,
  growthBonusPercent,
  month3WeeklyPace,
  registrationsMeetObjective,
  registrationsNeeded,
  uncollectedDeliveryAmount,
  type CommissionGrid,
} from './representative-commission.rules';

const tiers = [
  { minMonthlySales: 0, maxMonthlySales: 17319999, bonusPercent: 0 },
  { minMonthlySales: 17320000, maxMonthlySales: 39999999, bonusPercent: 0.5 },
  { minMonthlySales: 40000000, maxMonthlySales: 99999999, bonusPercent: 1 },
  { minMonthlySales: 100000000, maxMonthlySales: 199999999, bonusPercent: 1.5 },
  { minMonthlySales: 200000000, maxMonthlySales: null, bonusPercent: 2 },
];

function xafGrid(): CommissionGrid {
  return {
    currency: 'XAF',
    basePercent: 10,
    capPercent: 13,
    holdPercent: 10,
    holdDays: 90,
    registrationTarget: 40,
    objectiveThresholdPercent: 70,
    activationAmount: 4000,
    tiers,
  };
}

describe('representative commission rules', () => {
  it('records a waived delivery fee and floors net profit at zero', () => {
    expect(
      uncollectedDeliveryAmount({
        deliveryFeeWaived: true,
        baseDeliveryFee: 1000,
        perKmDeliveryFee: 500,
        firstOrderDiscount: 0,
      })
    ).toBe(1500);
    expect(
      computeRendasuaNetProfit({
        itemCommission: 1000,
        deductibleCosts: 1500,
        currency: 'XAF',
      })
    ).toBe(0);
    expect(
      computeRendasuaNetProfit({
        itemCommission: 4000,
        deductibleCosts: 1500,
        currency: 'XAF',
      })
    ).toBe(2500);
  });

  it('subtracts only the first-order discount when delivery was not waived', () => {
    expect(
      uncollectedDeliveryAmount({
        deliveryFeeWaived: false,
        baseDeliveryFee: 1000,
        perKmDeliveryFee: 200,
        firstOrderDiscount: 300,
      })
    ).toBe(300);
  });

  it.each([40, 27])(
    'pays a flat 10% with no premiums or growth bonus (%s registrations)',
    (registrations) => {
      const actual = computeStatement({
        eligible: 8_400_000,
        gmv: 48_000_000,
        registrations,
        activationCount: 17,
        fastStartEarned: 120_000,
        quarterlyEarned: 100_000,
        grid: xafGrid(),
      });
      expect(registrationsNeeded(xafGrid())).toBe(28);
      expect(registrationsMeetObjective(registrations, xafGrid())).toBe(
        registrations >= 28
      );
      expect(actual).toEqual({
        objectiveMet: registrations >= 28,
        growthPercent: 0,
        baseAmount: 840_000,
        growthAmount: 0,
        activationEarned: 0,
        activationPaid: 0,
        fastStartEarned: 0,
        fastStartPaid: 0,
        quarterlyEarned: 0,
        quarterlyPaid: 0,
        inCapTotal: 840_000,
        payableAmount: 756_000,
        holdAmount: 84_000,
      });
    }
  );

  it('uses only the reached sales tier', () => {
    expect(growthBonusPercent(17_319_999, tiers)).toBe(0);
    expect(growthBonusPercent(17_320_000, tiers)).toBe(0.5);
    expect(growthBonusPercent(200_000_000, tiers)).toBe(2);
  });

  it('treats month 3 pace as sales times 7 over 30', () => {
    expect(month3WeeklyPace(17_142_858)).toBeGreaterThanOrEqual(4_000_000);
  });

  it('rounds a CAD net to cents and an XAF net to a whole franc', () => {
    expect(
      computeRendasuaNetProfit({ itemCommission: 10.005, currency: 'CAD' })
    ).toBe(10.01);
    expect(
      computeRendasuaNetProfit({ itemCommission: 10.004, currency: 'USD' })
    ).toBe(10);
    expect(
      computeRendasuaNetProfit({ itemCommission: 10.6, currency: 'XAF' })
    ).toBe(11);
  });
});
