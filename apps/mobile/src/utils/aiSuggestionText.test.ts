import { describe, expect, it } from 'vitest';
import { isDifferentSuggestion } from './aiSuggestionText';

describe('isDifferentSuggestion', () => {
  it('treats identical copy (trim, collapsed spaces, case) as not a change', () => {
    expect(
      isDifferentSuggestion(
        'Visine Sterile Red Eye Relief Eye Drops',
        'Visine Sterile Red Eye Relief Eye Drops'
      )
    ).toBe(false);
    expect(
      isDifferentSuggestion(
        '  visine  sterile red eye relief eye drops ',
        'Visine Sterile Red Eye Relief Eye Drops'
      )
    ).toBe(false);
  });

  it('keeps a suggestion that really differs', () => {
    expect(isDifferentSuggestion('Visine Red Eye Drops', 'Visine')).toBe(true);
  });

  it('is false when there is no suggestion', () => {
    expect(isDifferentSuggestion(null, 'Visine')).toBe(false);
    expect(isDifferentSuggestion('   ', 'Visine')).toBe(false);
  });
});
