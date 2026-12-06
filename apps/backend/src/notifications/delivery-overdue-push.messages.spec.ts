import { buildDeliveryOverduePush } from './delivery-overdue-push.messages';

const personas = ['agent', 'business', 'client'] as const;
const stages = ['initial', 'reminder', 'escalated'] as const;

describe('buildDeliveryOverduePush', () => {
  it('has EN and FR copy for every persona and stage, with the order number', () => {
    for (const persona of personas) {
      for (const stage of stages) {
        for (const lang of ['en', 'fr']) {
          const m = buildDeliveryOverduePush({ persona, stage, orderNumber: 'R-42', preferredLanguage: lang });
          expect(m.title.length).toBeGreaterThan(0);
          expect(m.body.length).toBeGreaterThan(0);
          expect(`${m.title} ${m.body}`).toContain('R-42');
        }
      }
    }
  });

  it('buyer copy never says held / protected or mentions agent pay', () => {
    for (const stage of stages) {
      for (const lang of ['en', 'fr']) {
        const m = buildDeliveryOverduePush({ persona: 'client', stage, orderNumber: 'R-42', preferredLanguage: lang });
        expect(`${m.title} ${m.body}`).not.toMatch(/held|protect|bloqu|protég|paie|pay|gain|earn/i);
      }
    }
  });

  it('FR uses a non-breaking space before colons and curly apostrophes', () => {
    for (const persona of personas) {
      for (const stage of stages) {
        const m = buildDeliveryOverduePush({ persona, stage, orderNumber: 'R-42', preferredLanguage: 'fr' });
        const text = `${m.title} ${m.body}`;
        expect(text).not.toMatch(/[^\u00a0][:?!]/u);
        expect(text).not.toContain("'");
      }
    }
  });

  it('defaults to French', () => {
    expect(buildDeliveryOverduePush({ persona: 'agent', stage: 'initial', orderNumber: '1' }).title).toBe('Livraison en retard');
  });
});
