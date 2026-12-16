import { ItemsService } from './items.service';

const GENERAL = 'txcd_99999999';
const PREPARED = 'txcd_40060003';
const SELLER = 'txcd_40040000';

describe('ItemsService cooked-food Stripe tax code', () => {
  const baseItem = {
    id: 'item-1',
    business_id: 'business-1',
    name: 'Old name',
    description: 'Old description',
    moderation_status: 'draft',
    shipping_enabled: false,
    shipping_price: null,
  };
  const foodCategory = {
    item_sub_category_id: 42,
    item_sub_category: { item_category: { name: 'Restaurant & Cooked Food' } },
  };
  const otherCategory = {
    item_sub_category_id: 10,
    item_sub_category: { item_category: { name: 'Electronics' } },
  };

  function createService(item: Record<string, unknown> = baseItem) {
    const hasuraUser = {
      executeQuery: jest.fn().mockResolvedValue({ items_by_pk: item }),
    };
    const hasuraSystem = {
      executeMutation: jest.fn().mockResolvedValue({
        insert_items_one: { id: 'item-1', name: 'X', description: '', sku: null },
        update_items_by_pk: { id: 'item-1' },
      }),
      executeQuery: jest.fn().mockResolvedValue({
        supported_country_states: [],
        item_export_markets_aggregate: { aggregate: { count: 1 } },
      }),
    };
    const service = new ItemsService(
      hasuraUser as any,
      hasuraSystem as any,
      { syncItemEmbeddings: jest.fn().mockResolvedValue(undefined) } as any,
      { assertItemCanActivate: jest.fn().mockResolvedValue(undefined) } as any
    );
    const written = () => hasuraSystem.executeMutation.mock.calls[0][1].itemData;
    return { service, written };
  }

  describe('create', () => {
    it('gives a cooked-food item with no tax code the prepared-food code', async () => {
      const { service, written } = createService();
      await service.createItem('business-1', { name: 'Griot', is_cooked_food: true });
      expect(written().stripe_tax_code_id).toBe(PREPARED);
    });

    it('replaces the general default sent by the client for cooked food', async () => {
      const { service, written } = createService();
      await service.createItem('business-1', {
        name: 'Griot',
        is_cooked_food: true,
        stripe_tax_code_id: GENERAL,
      });
      expect(written().stripe_tax_code_id).toBe(PREPARED);
    });

    it('keeps a non-default code the seller chose', async () => {
      const { service, written } = createService();
      await service.createItem('business-1', {
        name: 'Griot',
        is_cooked_food: true,
        stripe_tax_code_id: SELLER,
      });
      expect(written().stripe_tax_code_id).toBe(SELLER);
    });

    it('leaves a non-cooked item on the general default', async () => {
      const { service, written } = createService();
      await service.createItem('business-1', {
        name: 'Lamp',
        stripe_tax_code_id: GENERAL,
      });
      expect(written().stripe_tax_code_id).toBe(GENERAL);
    });
  });

  describe('update', () => {
    it('upgrades a cooked item still on the general default', async () => {
      const { service, written } = createService({
        ...baseItem,
        ...foodCategory,
        is_cooked_food: true,
        stripe_tax_code_id: GENERAL,
      });
      await service.updateItem('business-1', 'item-1', { price: 1500 });
      expect(written().stripe_tax_code_id).toBe(PREPARED);
    });

    it('keeps a stored seller code on a cooked item', async () => {
      const { service, written } = createService({
        ...baseItem,
        ...foodCategory,
        is_cooked_food: true,
        stripe_tax_code_id: SELLER,
      });
      await service.updateItem('business-1', 'item-1', { price: 1500 });
      expect(written()).not.toHaveProperty('stripe_tax_code_id');
    });

    it('keeps a seller code sent in the same update', async () => {
      const { service, written } = createService({
        ...baseItem,
        ...foodCategory,
        is_cooked_food: true,
        stripe_tax_code_id: GENERAL,
      });
      await service.updateItem('business-1', 'item-1', {
        stripe_tax_code_id: SELLER,
      });
      expect(written().stripe_tax_code_id).toBe(SELLER);
    });

    it('assigns the prepared-food code when an item becomes cooked food', async () => {
      const { service, written } = createService({
        ...baseItem,
        ...otherCategory,
        is_cooked_food: false,
        stripe_tax_code_id: GENERAL,
      });
      await service.updateItem('business-1', 'item-1', { is_cooked_food: true });
      expect(written().stripe_tax_code_id).toBe(PREPARED);
    });

    it('reverts to the general default when an item stops being cooked food', async () => {
      const { service, written } = createService({
        ...baseItem,
        ...otherCategory,
        is_cooked_food: true,
        stripe_tax_code_id: PREPARED,
      });
      await service.updateItem('business-1', 'item-1', { is_cooked_food: false });
      expect(written().stripe_tax_code_id).toBe(GENERAL);
    });

    it('does not change a non-cooked item', async () => {
      const { service, written } = createService({
        ...baseItem,
        ...otherCategory,
        is_cooked_food: false,
        stripe_tax_code_id: GENERAL,
      });
      await service.updateItem('business-1', 'item-1', { price: 1500 });
      expect(written()).not.toHaveProperty('stripe_tax_code_id');
    });
  });
});
