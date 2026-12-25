import { resolveAgentContractTemplate } from './agent-contract-templates';

describe('resolveAgentContractTemplate', () => {
  it('uses the French representative template when the agent prefers French', () => {
    const template = resolveAgentContractTemplate({
      country: 'CA',
      preferredLanguage: 'fr',
    });
    expect(template.key).toBe('representative_fr');
    expect(template.boldsignTemplateId).toBe(
      '80541011-9884-430e-8a17-243fbd5400eb'
    );
  });

  it('uses the English representative template for Cameroon', () => {
    const template = resolveAgentContractTemplate({
      country: 'Cameroon',
      preferredLanguage: 'en',
    });
    expect(template.key).toBe('representative_en');
    expect(template.boldsignTemplateId).toBe(
      '41fe7358-919a-46c2-b575-51a813ad195e'
    );
    expect(template.needsNationality).toBe(true);
    expect(template.needsIdNumber).toBe(true);
    expect(template.needsIdDetails).toBe(true);
    expect(template.needsActivity).toBe(true);
  });

  it('uses French for Togo when the language tag starts with fr', () => {
    const template = resolveAgentContractTemplate({
      country: 'TG',
      preferredLanguage: 'fr-FR',
    });
    expect(template.key).toBe('representative_fr');
  });

  it('falls back to English when the country has no regional template', () => {
    const template = resolveAgentContractTemplate({
      country: 'PH',
      preferredLanguage: 'en',
    });
    expect(template.key).toBe('representative_en');
    expect(template.boldsignTemplateId).toBe(
      '41fe7358-919a-46c2-b575-51a813ad195e'
    );
  });

  it('ignores country and uses the address only for display helpers', () => {
    const french = resolveAgentContractTemplate({
      addressCountry: 'GA',
      preferredLanguage: 'fr',
    });
    const english = resolveAgentContractTemplate({
      country: 'PH',
      preferredLanguage: null,
    });
    expect(french.key).toBe('representative_fr');
    expect(english.key).toBe('representative_en');
  });
});
