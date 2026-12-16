import { BusinessItemsController } from './business-items.controller';

jest.mock('../auth/auth.guard', () => ({ AuthGuard: class AuthGuard {} }));

function build() {
  const businessItemsService = { getPageData: jest.fn().mockResolvedValue({ items: [] }) };
  const accessService = {
    resolveAccess: jest.fn().mockResolvedValue({ targetBusinessId: 'biz-own' }),
  };
  const controller = new BusinessItemsController(
    {} as any,
    businessItemsService as any,
    {} as any,
    accessService as any,
    {} as any,
    {} as any,
    {} as any
  );
  return { controller, businessItemsService, accessService };
}

describe('GET /business-items/page-data', () => {
  it('resolves the caller business first and loads everything by default (web)', async () => {
    const { controller, businessItemsService, accessService } = build();
    await controller.getPageData(undefined, undefined);
    expect(accessService.resolveAccess).toHaveBeenCalledWith(undefined);
    const [bizId, parts] = businessItemsService.getPageData.mock.calls[0];
    expect(bizId).toBe('biz-own');
    expect([...parts].sort()).toEqual(['available_items', 'items', 'locations']);
  });

  it('passes the requested parts through (mobile: items,locations)', async () => {
    const { controller, businessItemsService } = build();
    await controller.getPageData(undefined, 'items,locations');
    expect([...businessItemsService.getPageData.mock.calls[0][1]]).toEqual(['items', 'locations']);
  });

  it('rejects an unknown include before touching any data', async () => {
    const { controller, businessItemsService, accessService } = build();
    await expect(controller.getPageData(undefined, 'bogus')).rejects.toMatchObject({ status: 400 });
    expect(accessService.resolveAccess).not.toHaveBeenCalled();
    expect(businessItemsService.getPageData).not.toHaveBeenCalled();
  });
});
