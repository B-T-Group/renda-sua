import type { AiReviewModelResult } from './item-ai-review.types';
import {
  dropIdenticalSuggestion,
  isIdenticalSuggestion,
  resolveEmptyPropose,
  stripIdenticalCopySuggestions,
} from './strip-identical-copy-suggestions';

const base = (
  over: Partial<AiReviewModelResult> = {}
): AiReviewModelResult => ({
  decision: 'propose',
  reason: 'The product image is clear but the resolution is unknown.',
  issues: [],
  proposedTitle: null,
  proposedDescription: null,
  imageActions: [],
  ...over,
});

describe('identical AI copy suggestions', () => {
  it('treats trimmed, whitespace-collapsed, case-insensitive matches as identical', () => {
    expect(
      isIdenticalSuggestion(
        '  Visine  Sterile Red Eye Relief Eye Drops ',
        'visine sterile red eye relief eye drops'
      )
    ).toBe(true);
    expect(isIdenticalSuggestion('Visine Drops', 'Visine Eye Drops')).toBe(
      false
    );
    expect(isIdenticalSuggestion(null, 'x')).toBe(false);
    expect(isIdenticalSuggestion('   ', '')).toBe(false);
  });

  it('drops identical proposed values and keeps real changes', () => {
    expect(
      dropIdenticalSuggestion(
        'Visine Sterile Red Eye Relief Eye Drops',
        'Visine Sterile Red Eye Relief Eye Drops'
      )
    ).toBeNull();
    expect(dropIdenticalSuggestion('Visine Red Eye Drops', 'Visine')).toBe(
      'Visine Red Eye Drops'
    );
    expect(dropIdenticalSuggestion('  ', 'Visine')).toBeNull();
  });

  it('strips the echoed title from the Visine proposal and reports it', () => {
    const out = stripIdenticalCopySuggestions(
      base({
        proposedTitle: 'Visine Sterile Red Eye Relief Eye Drops',
        proposedDescription: 'Better description',
      }),
      {
        title: 'Visine Sterile Red Eye Relief Eye Drops',
        description: 'Old description',
      }
    );
    expect(out.result.proposedTitle).toBeNull();
    expect(out.result.proposedDescription).toBe('Better description');
    expect(out.strippedTitle).toBe(true);
    expect(out.strippedDescription).toBe(false);
  });

  it('strips an identical proposed description', () => {
    const out = stripIdenticalCopySuggestions(
      base({ proposedDescription: 'Same text\nhere' }),
      { title: 'T', description: 'Same text here' }
    );
    expect(out.result.proposedDescription).toBeNull();
    expect(out.strippedDescription).toBe(true);
  });

  it('upgrades an empty propose to approve when nothing blocks approval', () => {
    const out = resolveEmptyPropose(base(), {
      imageQualityBlocksApproval: false,
      strippedTitle: true,
      strippedDescription: false,
    });
    expect(out.decision).toBe('approve');
  });

  it('keeps propose when a real suggestion, image action, or price concern remains', () => {
    const ctx = {
      imageQualityBlocksApproval: false,
      strippedTitle: false,
      strippedDescription: false,
    };
    expect(
      resolveEmptyPropose(base({ proposedTitle: 'New title' }), ctx).decision
    ).toBe('propose');
    expect(
      resolveEmptyPropose(
        base({ imageActions: [{ imageId: 'i', action: 'cleanup' }] }),
        ctx
      ).decision
    ).toBe('propose');
    expect(
      resolveEmptyPropose(
        base({ imageActions: [{ imageId: 'i', action: 'replace_required' }] }),
        ctx
      ).decision
    ).toBe('propose');
    expect(
      resolveEmptyPropose(
        base({ issues: [{ field: 'price', code: 'P', message: 'low' }] }),
        ctx
      ).decision
    ).toBe('propose');
    expect(
      resolveEmptyPropose(base({ rubric: { priceOk: false } }), ctx).decision
    ).toBe('propose');
  });

  it('does not approve past a deterministic image-quality block or an inappropriate flag', () => {
    expect(
      resolveEmptyPropose(base(), {
        imageQualityBlocksApproval: true,
        strippedTitle: true,
        strippedDescription: false,
      }).decision
    ).toBe('propose');
    expect(
      resolveEmptyPropose(base({ rubric: { appropriate: false } }), {
        imageQualityBlocksApproval: false,
        strippedTitle: true,
        strippedDescription: false,
      }).decision
    ).toBe('propose');
  });

  it('leaves approve and reject untouched', () => {
    const ctx = {
      imageQualityBlocksApproval: false,
      strippedTitle: false,
      strippedDescription: false,
    };
    expect(
      resolveEmptyPropose(base({ decision: 'reject' }), ctx).decision
    ).toBe('reject');
    expect(
      resolveEmptyPropose(base({ decision: 'approve' }), ctx).decision
    ).toBe('approve');
  });
});
