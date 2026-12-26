import { describe, expect, it } from 'vitest';
import { buildMoreDetailsPreview } from './addItemMoreDetailsPreview';

const en = {
  conditionNew: 'New',
  conditionUsed: 'Used',
  placeholder: 'Brand, description, condition',
};
const fr = {
  conditionNew: 'Neuf',
  conditionUsed: 'Occasion',
  placeholder: 'Marque, description, état',
};

describe('buildMoreDetailsPreview', () => {
  it('shows brand, condition and description when filled (EN)', () => {
    expect(
      buildMoreDetailsPreview({
        ...en,
        brandName: "Palmer's",
        description: 'Crème hydratante au beurre de cacao',
        isUsed: false,
      })
    ).toEqual({
      text: "Palmer's · New · Crème hydratante au beurre de cacao",
      isPlaceholder: false,
    });
  });

  it('shows brand, condition and description when filled (FR)', () => {
    expect(
      buildMoreDetailsPreview({
        ...fr,
        brandName: "Palmer's",
        description: 'Crème hydratante',
        isUsed: true,
      })
    ).toEqual({
      text: "Palmer's · Occasion · Crème hydratante",
      isPlaceholder: false,
    });
  });

  it('shows condition and description when only the description is filled', () => {
    expect(
      buildMoreDetailsPreview({
        ...fr,
        brandName: '  ',
        description: 'Savon\ndoux   pour bébé',
      })
    ).toEqual({ text: 'Neuf · Savon doux pour bébé', isPlaceholder: false });
  });

  it('shows brand and condition when only the brand is filled', () => {
    expect(
      buildMoreDetailsPreview({ ...en, brandName: 'Nivea', description: '' })
    ).toEqual({ text: 'Nivea · New', isPlaceholder: false });
  });

  it('falls back to the placeholder when brand and description are empty', () => {
    expect(buildMoreDetailsPreview({ ...en })).toEqual({
      text: 'Brand, description, condition',
      isPlaceholder: true,
    });
    expect(
      buildMoreDetailsPreview({ ...fr, brandName: '', description: ' ', isUsed: true })
    ).toEqual({ text: 'Marque, description, état', isPlaceholder: true });
  });
});
