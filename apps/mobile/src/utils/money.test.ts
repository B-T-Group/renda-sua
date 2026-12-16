import { describe, expect, it } from 'vitest';
import { MONEY_SLOT, formatMoney, moneyParts, splitMoneyTemplate } from './money';

const NB = '\u00A0';

describe('formatMoney', () => {
  it('puts FCFA after the amount: commas in English, spaces in French', () => {
    expect(formatMoney(12000, 'XAF', 'en')).toBe(`12,000${NB}FCFA`);
    expect(formatMoney(12000, 'XAF', 'fr')).toBe(`12${NB}000${NB}FCFA`);
    expect(formatMoney(1500, 'XOF', 'en')).toBe(`1,500${NB}FCFA`);
    expect(formatMoney(1500, 'XOF', 'fr')).toBe(`1${NB}500${NB}FCFA`);
    expect(formatMoney(950, 'XAF', 'en')).toBe(`950${NB}FCFA`);
    expect(formatMoney(1234567.6, 'XAF', 'fr')).toBe(`1${NB}234${NB}568${NB}FCFA`);
    expect(formatMoney(1234567.6, 'XAF', 'en')).toBe(`1,234,568${NB}FCFA`);
  });

  it('defaults to FCFA and survives bad input', () => {
    expect(formatMoney(null, null, 'fr')).toBe(`0${NB}FCFA`);
    expect(formatMoney('12 500', 'XAF', 'fr')).toBe(`12${NB}500${NB}FCFA`);
    expect(formatMoney(Number.NaN, 'XAF', 'fr')).toBe(`0${NB}FCFA`);
    expect(formatMoney(-2500, 'XAF', 'fr')).toBe(`-2${NB}500${NB}FCFA`);
    expect(formatMoney(-2500, 'XAF', 'en')).toBe(`-2,500${NB}FCFA`);
  });

  it('puts the code after the amount for CAD in English', () => {
    expect(formatMoney(1250, 'CAD', 'en')).toBe('1,250.00\u00A0CAD');
    expect(formatMoney(1250, 'CAD', 'fr')).toBe(`1${NB}250,00${NB}$CA`);
    expect(formatMoney(1250, 'USD', 'fr')).toBe(`1${NB}250,00${NB}$`);
  });

  it('exposes parts for the styled component', () => {
    expect(moneyParts(12000, 'XAF', 'en')).toMatchObject({ amount: '12,000', unit: 'FCFA', unitFirst: false });
    expect(moneyParts(12000, 'XAF', 'fr')).toMatchObject({ amount: `12${NB}000`, unit: 'FCFA', unitFirst: false });
    expect(moneyParts(5, 'CAD', 'en')).toMatchObject({ amount: '5.00', unit: 'CAD', unitFirst: false });
  });

  it('splits a translated sentence around the amount', () => {
    expect(splitMoneyTemplate(`From ${MONEY_SLOT}`)).toEqual(['From ', '']);
    expect(splitMoneyTemplate(`À partir de ${MONEY_SLOT}`)).toEqual(['À partir de ', '']);
    expect(splitMoneyTemplate('no slot')).toBeNull();
  });
});
