import { HttpException } from '@nestjs/common';
import { BusinessItemsService } from './business-items.service';

function stockRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'opt-1',
    item_id: 'item-1',
    business_location_id: 'loc-1',
    reserved_quantity: 0,
    business_location: { business_id: 'biz-1' },
    order_items: [] as Array<{ id: string }>,
    ...overrides,
  };
}

function makeService() {
  const executeQuery = jest.fn();
  const executeMutation = jest.fn().mockResolvedValue({
    delete_business_inventory: { affected_rows: 2 },
  });
  const service = new BusinessItemsService(
    { executeQuery, executeMutation } as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    { recompute: jest.fn() } as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    { incrementGeneration: jest.fn() } as never,
    {} as never
  );
  return { service, executeQuery, executeMutation };
}

describe('deleteInventoryGroup', () => {
  it('deletes every row in one call when none are blocked', async () => {
    const { service, executeQuery, executeMutation } = makeService();
    const parent = stockRow({ id: 'parent' });
    const option = stockRow({ id: 'opt-1' });
    executeQuery.mockResolvedValue({ business_inventory: [option, parent] });

    await service.deleteInventoryGroup('biz-1', ['opt-1', 'parent']);

    expect(executeMutation).toHaveBeenCalledTimes(1);
    const [mutation, vars] = executeMutation.mock.calls[0];
    expect(mutation).toContain('delete_business_inventory');
    expect(vars).toEqual({ ids: ['opt-1', 'parent'] });
  });

  it('deletes nothing when the parent row has order history', async () => {
    const { service, executeQuery, executeMutation } = makeService();
    executeQuery.mockResolvedValue({
      business_inventory: [
        stockRow({ id: 'opt-1' }),
        stockRow({ id: 'parent', order_items: [{ id: 'order-item' }] }),
      ],
    });

    await expect(
      service.deleteInventoryGroup('biz-1', ['opt-1', 'parent'])
    ).rejects.toBeInstanceOf(HttpException);
    expect(executeMutation).not.toHaveBeenCalled();
  });

  it('deletes nothing when any row still has reserved stock', async () => {
    const { service, executeQuery, executeMutation } = makeService();
    executeQuery.mockResolvedValue({
      business_inventory: [
        stockRow({ id: 'opt-1', reserved_quantity: 2 }),
        stockRow({ id: 'parent' }),
      ],
    });

    await expect(
      service.deleteInventoryGroup('biz-1', ['opt-1', 'parent'])
    ).rejects.toMatchObject({ status: 409 });
    expect(executeMutation).not.toHaveBeenCalled();
  });

  it('refuses a row that belongs to another business', async () => {
    const { service, executeQuery, executeMutation } = makeService();
    executeQuery.mockResolvedValue({
      business_inventory: [
        stockRow({
          business_location: { business_id: 'other' },
        }),
      ],
    });

    await expect(
      service.deleteInventoryGroup('biz-1', ['opt-1'])
    ).rejects.toMatchObject({ status: 404 });
    expect(executeMutation).not.toHaveBeenCalled();
  });

  it('refuses rows from two locations', async () => {
    const { service, executeQuery, executeMutation } = makeService();
    executeQuery.mockResolvedValue({
      business_inventory: [
        stockRow({ id: 'a', business_location_id: 'loc-1' }),
        stockRow({ id: 'b', business_location_id: 'loc-2' }),
      ],
    });

    await expect(
      service.deleteInventoryGroup('biz-1', ['a', 'b'])
    ).rejects.toMatchObject({ status: 400 });
    expect(executeMutation).not.toHaveBeenCalled();
  });
});
