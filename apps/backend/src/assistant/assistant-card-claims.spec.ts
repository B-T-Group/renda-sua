import { claimsItemsWithoutCards, couldNotFindReply } from './assistant-card-claims';

const none = new Set<string>();

describe('claimsItemsWithoutCards', () => {
  it.each([
    ['Je vous ai trouvé une échelle. Veuillez consulter les cartes attachées pour plus d’informations.', ['search_rentals']],
    ['Je vous ai trouvé un parfum pour homme. Veuillez consulter les cartes attachées pour plus d’informations.', ['search_catalog']],
    ['Bonjour, je vous propose deux parfums. Veuillez consulter les cartes jointes.', ['search_catalog']],
    ["Here are some perfumes. Please check the attached app cards for more details.", []],
    ['I found 6 ladders for rent.', ['search_rentals']],
  ])('flags %s', (text, tools) => {
    expect(claimsItemsWithoutCards(text, new Set(tools))).toBe(true);
  });

  it.each([
    ['Je n’ai pas trouvé d’échelles disponibles pour location.', ['search_rentals']],
    ['I found your order #123.', ['get_order_status']],
    ['Les cartes de paiement acceptées sont MTN et Orange.', ['list_supported_payment_systems']],
    ['Vous pouvez payer par carte.', []],
    ['Here is a link: [View all results](/items?search=x)', ['search_catalog']],
  ])('allows %s', (text, tools) => {
    expect(claimsItemsWithoutCards(text, new Set(tools))).toBe(false);
  });

  it('does not treat an account tool answer as a search claim', () => {
    expect(claimsItemsWithoutCards('I found 2 orders.', new Set(['get_my_recent_orders']))).toBe(false);
    expect(claimsItemsWithoutCards('I found 2 orders.', none)).toBe(true);
  });

  it('has honest fallback copy with curly apostrophes in both languages', () => {
    expect(couldNotFindReply('en')).toContain('couldn’t find');
    expect(couldNotFindReply('fr')).toContain('n’ai rien trouvé');
    expect(couldNotFindReply('fr')).not.toContain("'");
  });
});
