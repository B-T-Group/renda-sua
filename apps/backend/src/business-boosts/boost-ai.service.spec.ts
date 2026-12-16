import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { BoostAiService } from './boost-ai.service';

const BOOST = '11111111-1111-4111-8111-111111111111';

function context(overrides: Record<string, unknown> = {}) {
  return {
    business_boosts_by_pk: {
      id: BOOST, status: 'draft', business_id: 'biz1', business_location_id: 'loc1', languages: ['fr', 'en'],
      custom_text: null, website_url: null, contact_phone: null,
      business: { name: 'Chez X' },
      business_location: { id: 'loc1', name: 'Akwa', is_restaurant: true, cuisine_label: 'Camerounaise', address: { city: 'Douala' } },
      ...overrides,
    },
  };
}

const inventory = {
  business_inventory: [
    { id: 'i1', computed_available_quantity: 2, item: { name: 'Ndolé', is_cooked_food: true, item_images: [{ image_url: 'https://img/1.jpg' }] } },
    { id: 'i2', computed_available_quantity: 2, item: { name: 'Poulet DG', is_cooked_food: true, item_images: [{ image_url: 'https://img/2.jpg' }] } },
    { id: 'i3', computed_available_quantity: 2, item: { name: 'Castel', item_sub_category: { name: 'Bières' }, item_images: [{ image_url: 'https://img/3.jpg' }] } },
  ],
};

describe('BoostAiService', () => {
  const hasura = { executeQuery: jest.fn(), executeMutation: jest.fn() };
  const bedrock = { complete: jest.fn() };
  const config = { get: jest.fn().mockReturnValue('https://rendasua.com') };
  let service: BoostAiService;

  beforeEach(() => {
    jest.resetAllMocks();
    config.get.mockReturnValue('https://rendasua.com');
    service = new BoostAiService(hasura as never, bedrock as never, config as never);
    hasura.executeQuery.mockImplementation(async (q: string) => (q.includes('BoostAiContext') ? context() : q.includes('BoostLocationItems') ? inventory : {}));
    hasura.executeMutation.mockImplementation(async (_q: string, vars: any) => ({ insert_business_boost_creatives: { returning: vars.objects } }));
  });

  it('writes FR/EN copy, image + carousel per language, never alcohol photos, policy-checked', async () => {
    bedrock.complete.mockImplementation(async (opts: any) => {
      const system = opts.messages[0].content as string;
      if (system.includes('pre-check')) return { text: JSON.stringify({ decision: 'pass', issues: [], reason: 'ok' }), model: 'm' };
      return {
        text: JSON.stringify({ variants: [
          { language: 'fr', headline: 'Chez X sur Rendasua', primary_text: "Le ndolé de Chez X, c'est ici !", description: 'Commandez sur Rendasua' },
          { language: 'en', headline: 'Chez X on Rendasua', primary_text: 'Try the ndolé at Chez X.', description: 'Order on Rendasua' },
        ] }),
        model: 'm',
      };
    });
    const out: any[] = await service.generateCreatives('biz1', BOOST);
    expect(out).toHaveLength(4);
    expect(out.map((c) => `${c.language}/${c.format}`)).toEqual(['fr/image', 'fr/carousel', 'en/image', 'en/carousel']);
    expect(out.filter((c) => c.is_selected).map((c) => c.format)).toEqual(['carousel', 'carousel']);
    expect(out.every((c) => c.policy_status === 'passed')).toBe(true);
    const photos = out.flatMap((c) => c.media.map((m: any) => m.inventory_id));
    expect(photos).not.toContain('i3');
    expect(out[0].primary_text).toBe('Le ndolé de Chez X, c’est ici\u00a0!');
  });

  it('falls back to template copy when the AI fails, and still runs the rule check', async () => {
    bedrock.complete.mockRejectedValue(new Error('throttled'));
    const out: any[] = await service.generateCreatives('biz1', BOOST);
    expect(out[0].headline).toBe('Chez X sur Rendasua');
    expect(out[0].policy_status).toBe('passed');
    expect(out[0].policy_check.issues).toEqual(['ai_check_unavailable']);
  });

  it('flags creatives the AI policy check rejects', async () => {
    bedrock.complete.mockImplementation(async (opts: any) =>
      (opts.messages[0].content as string).includes('pre-check')
        ? { text: JSON.stringify({ decision: 'flag', issues: ['misleading_claim'], reason: 'claims' }), model: 'm' }
        : { text: '{}', model: 'm' }
    );
    const out: any[] = await service.generateCreatives('biz1', BOOST);
    expect(out.every((c) => c.policy_status === 'flagged')).toBe(true);
  });

  it('refuses another business and paid boosts', async () => {
    await expect(service.generateCreatives('other', BOOST)).rejects.toBeInstanceOf(ForbiddenException);
    hasura.executeQuery.mockResolvedValue(context({ status: 'paid' }));
    await expect(service.generateCreatives('biz1', BOOST)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('hides policy_check details from the business', async () => {
    hasura.executeQuery.mockImplementation(async (q: string) =>
      q.includes('BoostAiContext') ? context() : { business_boost_creatives: [{ id: 'c1', policy_status: 'flagged', policy_check: { issues: ['x'] } }] }
    );
    const list = await service.listCreatives('biz1', BOOST);
    expect(list[0]).toEqual({ id: 'c1', policy_status: 'flagged' });
  });
});
