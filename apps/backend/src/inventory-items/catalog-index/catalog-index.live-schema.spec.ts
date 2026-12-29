import * as documents from './catalog-index.queries';

const url = process.env.HASURA_GRAPHQL_URL;
(url ? describe : describe.skip)('catalog index functions through Hasura', () => {
  async function call(query: string, variables: object, role?: string) {
    const response = await fetch(url as string, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-hasura-admin-secret': process.env.HASURA_GRAPHQL_ADMIN_SECRET ?? '',
        ...(role ? { 'x-hasura-role': role, 'x-hasura-user-id': '00000000-0000-0000-0000-000000000001' } : {}),
      },
      body: JSON.stringify({ query, variables }),
    });
    return (await response.json()) as { data?: any; errors?: any };
  }

  it('runs the sync tick', async () => {
    const body = await call(documents.CATALOG_SYNC_TICK, { batch: 10 });
    expect(body.errors).toBeUndefined();
    expect(body.data.catalog_sync_tick[0].result.locked).toBe(false);
  });

  it('runs catalog_page', async () => {
    const body = await call(documents.CATALOG_PAGE, { args: { country: 'CM', sort: 'recommended', limit: 5, category: 'a' } });
    expect(body.errors).toBeUndefined();
    expect(body.data.catalog_page[0].result).toEqual({ total: 0, rows: [] });
    const hidden = await call(documents.CATALOG_PAGE, { args: { country: 'CM' } }, 'user');
    expect(hidden.errors).toBeDefined();
  });

  it.each(['cheapest', 'fastest', 'top_rated', 'deals', 'relevance', 'relevance_stock'])('runs catalog_page for %s', async (sort) => {
    const body = await call(documents.CATALOG_PAGE, { args: { country: 'CM', sort, limit: 5 } });
    expect(body.errors).toBeUndefined();
    expect(body.data.catalog_page[0].result).toEqual({ total: 0, rows: [] });
  });

  it('runs catalog_parity_inputs for admins only', async () => {
    const args = { country: 'CM', ids: ['00000000-0000-0000-0000-000000000001'], markets: true };
    const body = await call(documents.CATALOG_PARITY_INPUTS, { args });
    expect(body.errors).toBeUndefined();
    expect(body.data.catalog_parity_inputs[0].result).toMatchObject({ mean: 0, rows: {} });
    expect((await call(documents.CATALOG_PARITY_INPUTS, { args }, 'user')).errors).toBeDefined();
  });

  it('runs the photo quality functions for admins only', async () => {
    const map = await call(documents.CATALOG_PHOTO_SCORES, { args: {} });
    expect(map.errors).toBeUndefined();
    expect(map.data.catalog_photo_scores_map[0].result).toEqual({ scores: {} });
    const q = await call(documents.CATALOG_PHOTO_QUEUE, { args: { op: 'claim', limit: 1 } });
    expect(q.errors).toBeUndefined();
    expect(q.data.catalog_photo_queue[0].result).toEqual({ rows: [] });
    expect((await call(documents.CATALOG_PHOTO_QUEUE, { args: { op: 'claim' } }, 'business')).errors).toBeDefined();
    expect((await call(documents.CATALOG_PHOTO_SCORES, { args: {} }, 'user')).errors).toBeDefined();
  });

  it('is hidden from client roles', async () => {
    for (const role of ['user', 'business', 'client']) {
      const body = await call(documents.CATALOG_SYNC_TICK, { batch: 10 }, role);
      expect(body.errors).toBeDefined();
    }
  });
});
