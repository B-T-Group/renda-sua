import { looksLikeItemSearch, skippedSearchNudge, skippedSearchTool } from './assistant-skipped-search';

const both = new Set(['search_catalog', 'search_rentals']);

describe('skippedSearchTool', () => {
  it('picks the rental search for a rental request and the catalog otherwise', () => {
    expect(skippedSearchTool('Je cherche une échelle pour location', new Set(), both)).toBe('search_rentals');
    expect(skippedSearchTool('Je cherche un parfum pour homme', new Set(), both)).toBe('search_catalog');
  });

  it('does nothing when a search already ran or the tool is off', () => {
    expect(skippedSearchTool('Je cherche un parfum', new Set(['search_catalog']), both)).toBeNull();
    expect(skippedSearchTool('Je cherche un parfum', new Set(), new Set(['search_rentals']))).toBeNull();
    expect(skippedSearchTool('Je cherche un parfum', new Set(), new Set())).toBeNull();
  });

  it('ignores how-it-works questions and plain chat', () => {
    expect(looksLikeItemSearch('Comment ça marche la location ?')).toBe(false);
    expect(looksLikeItemSearch('merci')).toBe(false);
    expect(looksLikeItemSearch("I'm looking for a ladder")).toBe(true);
  });
});

describe('skippedSearchNudge', () => {
  it('says plainly when no cards are attached', () => {
    expect(skippedSearchNudge('search_catalog', { content: 'No products found' })).toMatch(/No app cards are attached/);
    expect(skippedSearchNudge('search_catalog', { content: 'x', cards: [{ kind: 'item', id: '1' }] })).toMatch(/App cards are attached \(1\)/);
  });
});
