import { ItemAiProposalService } from './item-ai-proposal.service';
import { buildAiProposalView } from './item-ai-proposal-view';

const review = (raw: Record<string, unknown>, rubric: any = null) => ({
  id: 'rev-1',
  decision_reason: 'Price too low',
  proposed_title: null,
  proposed_description: null,
  rubric,
  raw_model_response: raw,
});

describe('buildAiProposalView', () => {
  it('exposes the price flag, message and suggested price', () => {
    const view = buildAiProposalView(
      review({
        issues: [{ field: 'price', code: 'PRICE_LOW', message: 'Too low' }],
        proposedPrice: 12,
      }),
      1
    );
    expect(view.price_review).toEqual({
      flagged: true,
      message: 'Too low',
      suggested_price: 12,
    });
    expect(view.proposed_price).toBe(12);
    expect(view).not.toHaveProperty('raw_model_response');
  });

  it('flags the price from the rubric when there is no issue entry', () => {
    const view = buildAiProposalView(review({ issues: [] }, { priceOk: false }), 1);
    expect(view.price_review).toEqual({
      flagged: true,
      message: null,
      suggested_price: null,
    });
  });

  it('does not flag the price when the AI did not', () => {
    const view = buildAiProposalView(
      review({ issues: [{ field: 'title', code: 'x', message: 'y' }], proposedPrice: 5 }),
      1
    );
    expect(view.price_review.flagged).toBe(false);
    expect(view.price_review.suggested_price).toBeNull();
  });

  it('drops unusable or unchanged suggested prices', () => {
    const issues = [{ field: 'price', code: 'P', message: 'm' }];
    for (const proposedPrice of [0, -3, 'abc', null, 1, Infinity]) {
      const view = buildAiProposalView(review({ issues, proposedPrice }), 1);
      expect(view.price_review.suggested_price).toBeNull();
    }
  });

  it('keeps a numeric string and a rubric-only suggestion', () => {
    const issues = [{ field: 'price', code: 'P', message: 'm' }];
    const fromString = buildAiProposalView(
      review({ issues, proposedPrice: '12.50' }),
      1
    );
    expect(fromString.price_review.suggested_price).toBe(12.5);

    const fromRubric = buildAiProposalView(
      review({ issues: [], proposedPrice: 12 }, { priceOk: false }),
      1
    );
    expect(fromRubric.price_review).toEqual({
      flagged: true,
      message: null,
      suggested_price: 12,
    });
  });

  it('drops issue rows that are not objects or have no field', () => {
    const view = buildAiProposalView(
      review({
        issues: [
          null,
          'x',
          { code: 'P', message: 'm' },
          { field: 'title', code: 'T', message: 'ok' },
        ],
        proposedPrice: 12,
      }),
      1
    );
    expect(view.issues).toEqual([{ field: 'title', code: 'T', message: 'ok' }]);
    expect(view.price_review.flagged).toBe(false);
    expect(view.proposed_price).toBe(12);
  });
});

describe('ItemAiProposalService accept price', () => {
  function build(
    raw: Record<string, unknown> = {},
    item: Record<string, unknown> = {}
  ) {
    const executeMutation = jest.fn().mockResolvedValue({});
    const hasuraSystem = {
      executeMutation,
      executeQuery: jest.fn().mockResolvedValue({
        items_by_pk: {
          id: 'item-1',
          business_id: 'b1',
          moderation_status: 'proposal_pending',
          price: 1,
          ...item,
        },
        item_ai_reviews: [review(raw)],
      }),
    };
    const service = new ItemAiProposalService(
      hasuraSystem as never,
      {
        getUser: jest.fn().mockResolvedValue({
          active_persona: 'business',
          business: { id: 'b1' },
        }),
      } as never,
      {} as never,
      { assertItemCanActivateAsSystem: jest.fn() } as never,
      { recompute: jest.fn() } as never
    );
    const copyUpdate = () =>
      executeMutation.mock.calls.find((c) => c[0].includes('UpdateItemCopy'));
    const syncUpdate = () =>
      executeMutation.mock.calls.find((c) =>
        c[0].includes('SyncInventoryPriceForItem')
      );
    return { service, copyUpdate, syncUpdate };
  }
  const base = { applyTitle: false, applyDescription: false };

  it('keeps the price unless applyPrice is true', async () => {
    const { service, copyUpdate } = build({ proposedPrice: 12 });
    await service.acceptProposal('item-1', { ...base, price: 20 });
    expect(copyUpdate()).toBeUndefined();
  });

  it('applies the seller-edited price', async () => {
    const { service, copyUpdate } = build({ proposedPrice: 12 });
    await service.acceptProposal('item-1', { ...base, applyPrice: true, price: 20 });
    expect(copyUpdate()[1]._set).toEqual({ price: 20 });
  });

  it('moves stock rows that mirrored the old price to the new price', async () => {
    const { service, syncUpdate } = build({ proposedPrice: 12 });
    await service.acceptProposal('item-1', { ...base, applyPrice: true, price: 20 });
    expect(syncUpdate()[1]).toEqual({ itemId: 'item-1', oldPrice: 1, newPrice: 20 });
  });

  it('does not touch stock rows when the price is kept', async () => {
    const { service, syncUpdate } = build({ proposedPrice: 12 });
    await service.acceptProposal('item-1', base);
    expect(syncUpdate()).toBeUndefined();
  });

  it('applies the AI suggested price when none is sent', async () => {
    const { service, copyUpdate } = build({ proposedPrice: 12 });
    await service.acceptProposal('item-1', { ...base, applyPrice: true });
    expect(copyUpdate()[1]._set).toEqual({ price: 12 });
  });

  it('rejects applyPrice without any usable price', async () => {
    const { service } = build({});
    await expect(
      service.acceptProposal('item-1', { ...base, applyPrice: true })
    ).rejects.toMatchObject({ status: 400 });
  });

  it('rejects a non-positive or non-finite price and does not write', async () => {
    for (const price of [0, -1, Infinity, Number.NaN]) {
      const { service, copyUpdate } = build({ proposedPrice: 12 });
      await expect(
        service.acceptProposal('item-1', { ...base, applyPrice: true, price })
      ).rejects.toMatchObject({ status: 400 });
      expect(copyUpdate()).toBeUndefined();
    }
  });

  it('does not rewrite stock when the accepted price already matches', async () => {
    const { service, copyUpdate, syncUpdate } = build({ proposedPrice: 12 });
    await service.acceptProposal('item-1', {
      ...base,
      applyPrice: true,
      price: 1,
    });
    expect(copyUpdate()[1]._set).toEqual({ price: 1 });
    expect(syncUpdate()).toBeUndefined();
  });

  it('syncs stock when the stored price is a numeric string', async () => {
    const { service, syncUpdate } = build(
      { proposedPrice: 12 },
      { price: '1.50' }
    );
    await service.acceptProposal('item-1', {
      ...base,
      applyPrice: true,
      price: 9,
    });
    expect(syncUpdate()[1]).toEqual({
      itemId: 'item-1',
      oldPrice: 1.5,
      newPrice: 9,
    });
  });

  it('refuses another business and a closed proposal before writing', async () => {
    const foreign = build({ proposedPrice: 12 }, { business_id: 'other' });
    await expect(
      foreign.service.acceptProposal('item-1', {
        ...base,
        applyPrice: true,
        price: 20,
      })
    ).rejects.toMatchObject({ status: 403 });
    expect(foreign.copyUpdate()).toBeUndefined();

    const closed = build(
      { proposedPrice: 12 },
      { moderation_status: 'approved' }
    );
    await expect(
      closed.service.acceptProposal('item-1', {
        ...base,
        applyPrice: true,
        price: 20,
      })
    ).rejects.toMatchObject({ status: 400 });
    expect(closed.copyUpdate()).toBeUndefined();
  });
});

describe('ItemAiProposalService accept title limit', () => {
  function build(proposedTitle: string | null) {
    const executeMutation = jest.fn().mockResolvedValue({});
    const hasuraSystem = {
      executeMutation,
      executeQuery: jest.fn().mockResolvedValue({
        items_by_pk: {
          id: 'item-1',
          business_id: 'b1',
          moderation_status: 'proposal_pending',
          price: 1,
        },
        item_ai_reviews: [{ ...review({}), proposed_title: proposedTitle }],
      }),
    };
    const service = new ItemAiProposalService(
      hasuraSystem as never,
      {
        getUser: jest.fn().mockResolvedValue({
          active_persona: 'business',
          business: { id: 'b1' },
        }),
      } as never,
      {} as never,
      { assertItemCanActivateAsSystem: jest.fn() } as never,
      { recompute: jest.fn() } as never
    );
    const copyUpdate = () =>
      executeMutation.mock.calls.find((c) => c[0].includes('UpdateItemCopy'));
    return { service, copyUpdate };
  }
  const base = { applyTitle: true, applyDescription: false };

  it('rejects a seller-typed title over 80 characters before writing', async () => {
    const { service, copyUpdate } = build('Short AI title');
    await expect(
      service.acceptProposal('item-1', { ...base, title: 'y'.repeat(81) })
    ).rejects.toMatchObject({
      status: 400,
      response: { error: 'ITEM_TITLE_TOO_LONG' },
    });
    expect(copyUpdate()).toBeUndefined();
  });

  it('shortens an older stored AI title that is over the limit', async () => {
    const { service, copyUpdate } = build(
      'Premium stainless steel kitchen knife set with wooden block and sharpener for home chefs'
    );
    await service.acceptProposal('item-1', base);
    const name = copyUpdate()[1]._set.name as string;
    expect(name.length).toBeLessThanOrEqual(80);
    expect(name.startsWith('Premium stainless steel kitchen knife set')).toBe(true);
  });

  it('applies a title within the limit unchanged', async () => {
    const { service, copyUpdate } = build('Chef knife');
    await service.acceptProposal('item-1', { ...base, title: 'My knife' });
    expect(copyUpdate()[1]._set).toEqual({ name: 'My knife' });
  });
});

describe('ItemAiProposalService getProposal identical suggestions', () => {
  function buildGet(proposedTitle: string | null, proposedDescription: string | null) {
    const hasuraSystem = {
      executeMutation: jest.fn(),
      executeQuery: jest.fn().mockResolvedValue({
        items_by_pk: {
          id: 'item-1',
          business_id: 'b1',
          moderation_status: 'proposal_pending',
          price: 1,
          name: 'Visine Sterile Red Eye Relief Eye Drops',
          description: 'Eye drops for red eyes.',
        },
        item_ai_reviews: [
          {
            ...review({ issues: [] }),
            proposed_title: proposedTitle,
            proposed_description: proposedDescription,
          },
        ],
      }),
    };
    return new ItemAiProposalService(
      hasuraSystem as never,
      {
        getUser: jest.fn().mockResolvedValue({
          active_persona: 'business',
          business: { id: 'b1' },
        }),
      } as never,
      {} as never,
      {} as never,
      { recompute: jest.fn() } as never
    );
  }

  it('hides a stored proposed title identical to the current title', async () => {
    const service = buildGet(
      'visine sterile  red eye relief eye drops',
      'A clearer description'
    );
    const res = await service.getProposal('item-1');
    expect(res.proposal?.proposed_title).toBeNull();
    expect(res.proposal?.proposed_description).toBe('A clearer description');
  });

  it('keeps a proposed title that actually differs', async () => {
    const service = buildGet('Visine Red Eye Drops', 'Eye drops for red eyes.');
    const res = await service.getProposal('item-1');
    expect(res.proposal?.proposed_title).toBe('Visine Red Eye Drops');
    expect(res.proposal?.proposed_description).toBeNull();
  });
});
