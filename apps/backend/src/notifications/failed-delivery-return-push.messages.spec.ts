import { buildFailedDeliveryReturnPush } from './failed-delivery-return-push.messages';

describe('failed delivery return push copy', () => {
  it('has EN and FR copy for the agent and the seller, with the order number', () => {
    for (const lang of ['en', 'fr']) {
      const agent = buildFailedDeliveryReturnPush({
        persona: 'agent',
        stage: 'requested',
        orderNumber: 'R-9',
        preferredLanguage: lang,
      });
      const seller = buildFailedDeliveryReturnPush({
        persona: 'business',
        stage: 'handed_over',
        orderNumber: 'R-9',
        preferredLanguage: lang,
      });
      expect(agent.body).toContain('R-9');
      expect(seller.body).toContain('R-9');
      expect(agent.title).not.toBe(seller.title);
    }
  });

  it('only warns about earnings when they are at stake, and never says held, protected or agent pay', () => {
    const plain = buildFailedDeliveryReturnPush({
      persona: 'business',
      stage: 'handed_over',
      orderNumber: 'R-9',
      preferredLanguage: 'en',
    });
    const stake = buildFailedDeliveryReturnPush({
      persona: 'business',
      stage: 'handed_over',
      orderNumber: 'R-9',
      earningsAtStake: true,
      preferredLanguage: 'en',
    });
    expect(plain.body).not.toMatch(/earnings/i);
    expect(stake.body).toMatch(/takes back the earnings/);
    const fr = buildFailedDeliveryReturnPush({
      persona: 'business',
      stage: 'handed_over',
      orderNumber: 'R-9',
      earningsAtStake: true,
      preferredLanguage: 'fr',
    });
    expect(fr.body).toMatch(/seront repris/);
    for (const m of [plain, stake, fr])
      expect(m.body).not.toMatch(/held|protected|retenu|prot[eé]g/i);
  });

  it('uses French typography: non-breaking space before ? and guillemets', () => {
    const fr = buildFailedDeliveryReturnPush({
      persona: 'business',
      stage: 'handed_over',
      orderNumber: 'R-9',
      preferredLanguage: 'fr',
    });
    expect(fr.title).toContain('\u00a0?');
    const agent = buildFailedDeliveryReturnPush({
      persona: 'agent',
      stage: 'requested',
      orderNumber: 'R-9',
      preferredLanguage: 'fr',
    });
    expect(agent.body).toContain('«\u00a0Je l’ai rapporté\u00a0»');
  });
});
