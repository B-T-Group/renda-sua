import { broaderCatalogTerms } from './assistant-catalog-query';

describe('broaderCatalogTerms', () => {
  it('drops filler and audience words so a natural phrase finds the product', () => {
    expect(broaderCatalogTerms('parfum pour homme')).toEqual(['parfum', 'perfume']);
    expect(broaderCatalogTerms('Je cherche une échelle pour location')).toEqual(['échelle']);
  });

  it('maps common English words to the French catalog word', () => {
    expect(broaderCatalogTerms("men's perfume")).toEqual(['perfume', 'parfum']);
    expect(broaderCatalogTerms('ladder')).toEqual(['échelle']);
  });

  it('never repeats the query and caps the number of retries', () => {
    expect(broaderCatalogTerms('parfum')).not.toContain('parfum');
    expect(broaderCatalogTerms('a b sac main pour femme en cuir noir').length).toBeLessThanOrEqual(4);
  });

  it('returns nothing for a single content word with no synonym', () => {
    expect(broaderCatalogTerms('téléphone')).toEqual([]);
  });
});
