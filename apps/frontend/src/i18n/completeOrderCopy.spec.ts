import en from '../../public/locales/en.json';
import fr from '../../public/locales/fr.json';

const enCopy = en.orders.completeOrder as Record<string, string>;
const frCopy = fr.orders.completeOrder as Record<string, string>;

describe('Complete order confirm copy', () => {
  it('has the same keys in English and French', () => {
    expect(Object.keys(frCopy).sort()).toEqual(Object.keys(enCopy).sort());
  });

  it('asks "Complete this order?" with a yes and a not yet', () => {
    expect(enCopy.confirmTitle).toBe('Complete this order?');
    expect(enCopy.confirmYes).toBe('Yes, complete order');
    expect(enCopy.confirmNo).toBe('Not yet');
  });

  it('keeps French typography: vous, curly apostrophe, no-break space before ?', () => {
    expect(frCopy.confirmTitle).toBe('Terminer cette commande\u00a0?');
    expect(frCopy.confirmBody).toBe('Ne la terminez qu’une fois votre commande entre vos mains.');
    for (const value of Object.values(frCopy)) {
      expect(value).not.toContain("'");
      expect(value).not.toMatch(/ [:?!%]/);
    }
  });

  it('never says held or protected, and never mentions agent pay', () => {
    for (const value of [...Object.values(enCopy), ...Object.values(frCopy)]) {
      expect(value).not.toMatch(/\b(held|hold|protected|protection|agent|livreur|retenu|protégé)\b/i);
    }
  });
});
