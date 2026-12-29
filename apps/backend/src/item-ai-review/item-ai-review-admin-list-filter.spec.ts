import { ItemAiReviewAdminService } from './item-ai-review-admin.service';

describe('ItemAiReviewAdminService admin list filters on the effective decision', () => {
  function build() {
    const executeQuery = jest.fn(async () => ({
      item_ai_reviews: [],
      item_ai_reviews_aggregate: { aggregate: { count: 0 } },
    }));
    const service = new ItemAiReviewAdminService(
      { executeQuery, executeMutation: jest.fn() } as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any
    );
    return { service, executeQuery };
  }

  async function whereFor(status?: string) {
    const { service, executeQuery } = build();
    await service.listReviews({ status, page: 1, limit: 20 });
    const [, vars] = executeQuery.mock.calls[0] as unknown as [string, any];
    return vars.where._and as any[];
  }

  const notOverridden = {
    _or: [
      { admin_override_action: { _is_null: true } },
      { admin_override_action: { _eq: 'none' } },
    ],
  };

  it('hides overridden proposals from the proposal tab', async () => {
    const and = await whereFor('proposal');
    expect(and).toContainEqual({ status: { _eq: 'proposal' } });
    expect(and).toContainEqual(notOverridden);
  });

  it('lists force-approved reviews under approved', async () => {
    const and = await whereFor('approved');
    expect(and).toContainEqual({
      _or: [
        { admin_override_action: { _eq: 'force_approve' } },
        { _and: [{ status: { _eq: 'approved' } }, notOverridden] },
      ],
    });
  });

  it('lists force-rejected reviews under rejected', async () => {
    const and = await whereFor('rejected');
    expect(and).toContainEqual({
      _or: [
        { admin_override_action: { _eq: 'force_reject' } },
        { _and: [{ status: { _eq: 'rejected' } }, notOverridden] },
      ],
    });
  });

  it('keeps every non-running review under all', async () => {
    const and = await whereFor('all');
    expect(and).toEqual([{ status: { _neq: 'running' } }]);
  });

  it('selects the primary item image in the list query', async () => {
    const { service, executeQuery } = build();
    await service.listReviews({ page: 1, limit: 20 });
    const [q] = executeQuery.mock.calls[0] as unknown as [string];
    expect(q).toMatch(/item_images\(order_by: \{ display_order: asc \}, limit: 1\)/);
    expect(q).toContain('display_url');
  });
});

describe('ItemAiReviewAdminService records the override only after the item change', () => {
  function build(opts: { failActivate?: boolean } = {}) {
    const calls: string[] = [];
    const executeQuery = jest.fn(async () => ({
      item_ai_reviews_by_pk: {
        id: 'rev-1',
        item_id: 'item-1',
        item: { id: 'item-1', name: 'Lamp', moderation_status: 'proposal_pending' },
      },
    }));
    const executeMutation = jest.fn(async (q: string) => {
      calls.push(q.includes('SetAiReviewOverride') ? 'override' : 'item');
      return {};
    });
    const activationValidation = {
      assertItemCanActivateAsSystem: jest.fn(async () => {
        if (opts.failActivate) throw new Error('cannot activate');
      }),
    };
    const service = new ItemAiReviewAdminService(
      { executeQuery, executeMutation } as any,
      {} as any,
      { sendSaleItemApprovedEmail: jest.fn() } as any,
      activationValidation as any,
      { recompute: jest.fn() } as any,
      { noteApproved: jest.fn() } as any
    );
    return { service, calls };
  }

  it('writes the override after approving the item', async () => {
    const { service, calls } = build();
    await service.override('rev-1', 'admin-1', { action: 'force_approve' } as any);
    expect(calls).toEqual(['item', 'override']);
  });

  it('does not mark the review overridden when approval fails', async () => {
    const { service, calls } = build({ failActivate: true });
    await expect(
      service.override('rev-1', 'admin-1', { action: 'force_approve' } as any)
    ).rejects.toThrow('cannot activate');
    expect(calls).not.toContain('override');
  });
});
