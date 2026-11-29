import en from '../../../i18n/locales/en.json';
import fr from '../../../i18n/locales/fr.json';

describe('leave-store copy', () => {
  it('English strings match the approved wording', () => {
    const a = en.dedicatedAgents.agent;
    expect(a.leaveStore).toBe('Leave this store');
    expect(a.leaveConfirmTitle).toBe('Leave {{store}}?');
    expect(a.leaveConfirmCta).toBe('Leave store');
    expect(a.leaveConfirmStay).toBe('Stay');
    expect(a.leaveBlockedTitle).toBe('Finish your current delivery first');
    expect(en.dedicatedAgents.errors.orders_in_progress).toContain('Finish your current delivery');
  });

  it('French uses vous, typographic apostrophes, and a non-breaking space before : and ?', () => {
    const a = fr.dedicatedAgents.agent;
    expect(a.leaveStore).toBe('Quitter cette boutique');
    expect(a.leaveConfirmTitle).toBe('Quitter {{store}}\u00a0?');
    expect(a.leaveConfirmTitle).toContain('\u00a0?');
    expect(a.leaveConfirmSlots).toContain('\u00a0:');
    expect(a.leaveConfirmBody).toContain('Vous ');
    expect(a.leaveConfirmBody).toContain('\u2019');
    expect(a.leaveConfirmHint).toContain('aujourd\u2019hui');
    expect(a.leaveBlockedTitle).toContain('d\u2019abord');
    expect(fr.dedicatedAgents.errors.orders_in_progress).toContain('Terminez votre livraison');
  });
});
