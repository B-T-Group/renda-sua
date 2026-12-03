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
    for (const proposedPrice of [0, -3, 'abc', null, 1]) {
      const view = buildAiProposalView(review({ issues, proposedPrice }), 1);
      expect(view.price_review.suggested_price).toBeNull();
    }
  });
});

describe('ItemAiProposalService accept price', () => {
  function build(raw: Record<string, unknown> = {}) {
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
});
