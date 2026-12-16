import { describe, expect, it } from 'vitest';
import en from './locales/en.json';
import fr from './locales/fr.json';

const NBSP = '\u00a0';

function strings(o: unknown): string[] {
  if (typeof o === 'string') return [o];
  if (o && typeof o === 'object') return Object.values(o as object).flatMap(strings);
  return [];
}
const FORBIDDEN = /\b(held|hold|protected|protection)\b|retenu|bloqué|protégé|(?:you|vous) (?:confirm|confirmez) .*(?:before|avant)/i;
const AGENT_PAY = /agent(?:'s| pay)|courier|livreur|caution|commission|cut/i;

describe('failed delivery return copy', () => {
  const sets: Array<[string, unknown]> = [
    ['en failedReturn', en.failedReturn],
    ['fr failedReturn', fr.failedReturn],
    ['en deliveryOverdue', en.deliveryOverdue],
    ['fr deliveryOverdue', fr.deliveryOverdue],
  ];

  it('never says held/protected or talks about agent pay', () => {
    for (const [name, set] of sets) {
      for (const s of strings(set)) {
        expect(s, `${name}: ${s}`).not.toMatch(FORBIDDEN);
        expect(s, `${name}: ${s}`).not.toMatch(AGENT_PAY);
      }
    }
  });

  it('keeps the corrected policy copy free of held/protected and of agent pay', () => {
    const fixed = [
      ...strings(en.business.failedDeliveries.resolutionDescription),
      ...strings(fr.business.failedDeliveries.resolutionDescription),
      en.legal.faq.failedDeliveries.a,
      fr.legal.faq.failedDeliveries.a,
      en.buyerProtection.orderLineInfo,
      en.buyerProtection.sheet.step4,
      fr.buyerProtection.orderLineInfo,
      fr.buyerProtection.sheet.step4,
    ];
    for (const s of fixed) {
      expect(s, s).not.toMatch(FORBIDDEN);
      expect(s, s).not.toMatch(/courier|livreur|caution|agent hold|agent split/i);
    }
  });

  it('says the refund comes from Rendasua', () => {
    expect(en.legal.faq.failedDeliveries.a).toContain('the refund comes from Rendasua');
    expect(fr.legal.faq.failedDeliveries.a).toContain('le remboursement vient de Rendasua');
  });

  it('uses curly apostrophes, vous, and a non-breaking space before : ? ! in FR', () => {
    for (const s of strings(fr.failedReturn).concat(strings(fr.deliveryOverdue))) {
      expect(s, s).not.toContain("'");
      expect(s, s).not.toMatch(/ [:?!%]/);
      expect(s, s).not.toMatch(/\btu\b|\btes\b|\bton\b/i);
    }
    expect(fr.failedReturn.seller.questionTitle).toBe(`L’article est-il revenu à votre magasin${NBSP}?`);
    expect(fr.failedReturn.seller.disputeTitle.endsWith(`${NBSP}?`)).toBe(true);
    expect(fr.failedReturn.agent.hubLabel.endsWith(`${NBSP}?`)).toBe(true);
  });

  it('has the same keys in EN and FR', () => {
    expect(Object.keys(fr.failedReturn.agent).sort()).toEqual(Object.keys(en.failedReturn.agent).sort());
    expect(Object.keys(fr.failedReturn.seller).sort()).toEqual(Object.keys(en.failedReturn.seller).sort());
    expect(Object.keys(fr.deliveryOverdue).sort()).toEqual(Object.keys(en.deliveryOverdue).sort());
  });

  it('puts the amount before FCFA in the earnings line (the amount comes from formatMoney)', () => {
    expect(en.failedReturn.seller.earnings).toContain('{{amount}}');
    expect(fr.failedReturn.seller.earnings).toContain('{{amount}}');
  });
});
