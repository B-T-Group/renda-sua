import { HttpException } from '@nestjs/common';
import { resolveExportOrderManager } from './export-order-manager.util';

describe('resolveExportOrderManager', () => {
  const order = { id: 'ord-1', business_id: 'biz-1' } as any;
  const transitions = { getOrder: jest.fn().mockResolvedValue(order) };

  it('lets an admin act on any order', async () => {
    const hasuraUser = {
      getUser: jest.fn().mockResolvedValue({ id: 'admin-1' }),
    };
    await expect(
      resolveExportOrderManager(
        hasuraUser as any,
        transitions as any,
        'ord-1',
        'admin'
      )
    ).resolves.toEqual({ userId: 'admin-1', role: 'admin', order });
  });

  it('lets the selling business act on its own order', async () => {
    const hasuraUser = {
      getUser: jest
        .fn()
        .mockResolvedValue({ id: 'u1', business: { id: 'biz-1' } }),
    };
    await expect(
      resolveExportOrderManager(
        hasuraUser as any,
        transitions as any,
        'ord-1',
        'business'
      )
    ).resolves.toEqual({ userId: 'u1', role: 'business', order });
  });

  it.each([
    ['another business', { id: 'u2', business: { id: 'biz-2' } }],
    ['a user with no business', { id: 'u3' }],
    ['an empty business id', { id: 'u4', business: { id: '' } }],
    ['a null business id', { id: 'u5', business: { id: null } }],
    ['a padded business id', { id: 'u6', business: { id: 'biz-1 ' } }],
  ])('refuses %s with 403', async (_label, user) => {
    const hasuraUser = { getUser: jest.fn().mockResolvedValue(user) };
    const err = await resolveExportOrderManager(
      hasuraUser as any,
      transitions as any,
      'ord-1',
      'business'
    ).catch((e: any) => e);
    expect(err).toBeInstanceOf(HttpException);
    expect(err.getStatus()).toBe(403);
  });

  it('passes a missing order through as 404', async () => {
    const hasuraUser = {
      getUser: jest
        .fn()
        .mockResolvedValue({ id: 'u1', business: { id: 'biz-1' } }),
    };
    const missing = {
      getOrder: jest
        .fn()
        .mockRejectedValue(new HttpException('Export order not found', 404)),
    };
    await expect(
      resolveExportOrderManager(
        hasuraUser as any,
        missing as any,
        'nope',
        'business'
      )
    ).rejects.toMatchObject({ status: 404 });
  });
});
