import {
  allocateCheckoutLineTax,
  splitMinorByWeights,
} from './checkout-line-tax.util';

describe('splitMinorByWeights', () => {
  it('splits exactly, largest remainder first, ties to the earlier line', () => {
    expect(splitMinorByWeights(10, [1, 1, 1])).toEqual([4, 3, 3]);
    expect(splitMinorByWeights(1, [5, 5])).toEqual([1, 0]);
    expect(splitMinorByWeights(7, [2, 3, 5])).toEqual([1, 2, 4]);
  });

  it('returns zeros when there is nothing to split', () => {
    expect(splitMinorByWeights(0, [1, 2])).toEqual([0, 0]);
    expect(splitMinorByWeights(5, [0, 0])).toEqual([0, 0]);
  });

  it.each([
    [1, [1, 1, 1, 1, 1, 1, 1]],
    [99, [333, 1, 667]],
    [1234, [7, 13, 29, 41]],
  ])('always sums to the total (%i over %j)', (total, weights) => {
    const shares = splitMinorByWeights(total, weights as number[]);
    expect(shares.reduce((s, x) => s + x, 0)).toBe(total);
    expect(shares.every((s) => Number.isInteger(s) && s >= 0)).toBe(true);
  });
});

describe('allocateCheckoutLineTax', () => {
  it('adds the item tax and a commission-weighted share of the commission tax', () => {
    // Line A: merchant 10.00, buyer 10.75 (commission 0.75). Line B: merchant 20.00, buyer 21.50 (1.50).
    const result = allocateCheckoutLineTax(
      [
        { buyerLineMinor: 1075, merchantLineMinor: 1000, itemTaxMinor: 130 },
        { buyerLineMinor: 2150, merchantLineMinor: 2000, itemTaxMinor: 260 },
      ],
      29 // 13% of 2.25 commission = 0.2925 -> Stripe rounds to 29
    );
    expect(result).toEqual([
      { lineTaxMinor: 130 + 10, itemTaxMinor: 130, commissionTaxMinor: 10, lineTotalAfterTaxMinor: 1075 + 140 },
      { lineTaxMinor: 260 + 19, itemTaxMinor: 260, commissionTaxMinor: 19, lineTotalAfterTaxMinor: 2150 + 279 },
    ]);
  });

  it('leaves the cent that does not split evenly on the line with the largest remainder, then the earlier line', () => {
    const result = allocateCheckoutLineTax(
      [
        { buyerLineMinor: 1010, merchantLineMinor: 1000, itemTaxMinor: 0 },
        { buyerLineMinor: 1010, merchantLineMinor: 1000, itemTaxMinor: 0 },
        { buyerLineMinor: 1010, merchantLineMinor: 1000, itemTaxMinor: 0 },
      ],
      2
    );
    expect(result?.map((r) => r.commissionTaxMinor)).toEqual([1, 1, 0]);
  });

  it('a tax-exempt line (no item tax) still carries its commission tax share', () => {
    const result = allocateCheckoutLineTax(
      [{ buyerLineMinor: 1075, merchantLineMinor: 1000, itemTaxMinor: 0 }],
      10
    );
    expect(result?.[0]).toMatchObject({ lineTaxMinor: 10, lineTotalAfterTaxMinor: 1085 });
  });

  it('without commission there is no commission tax to allocate (promo / legacy)', () => {
    const result = allocateCheckoutLineTax(
      [{ buyerLineMinor: 1000, merchantLineMinor: 1000, itemTaxMinor: 130 }],
      0
    );
    expect(result?.[0]).toMatchObject({ commissionTaxMinor: 0, lineTaxMinor: 130 });
  });

  it('returns null for commission tax with no commission on any line (never guess)', () => {
    expect(
      allocateCheckoutLineTax(
        [{ buyerLineMinor: 1000, merchantLineMinor: 1000, itemTaxMinor: 0 }],
        5
      )
    ).toBeNull();
  });

  it('line taxes always add up to item tax + commission tax', () => {
    const lines = [
      { buyerLineMinor: 3333, merchantLineMinor: 3000, itemTaxMinor: 167 },
      { buyerLineMinor: 777, merchantLineMinor: 700, itemTaxMinor: 35 },
      { buyerLineMinor: 5000, merchantLineMinor: 4500, itemTaxMinor: 0 },
    ];
    const result = allocateCheckoutLineTax(lines, 91)!;
    expect(result.reduce((s, r) => s + r.lineTaxMinor, 0)).toBe(167 + 35 + 91);
  });
});
