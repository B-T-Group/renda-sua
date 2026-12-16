import { DELEGATION_PERMISSIONS } from '../delegations/delegation.constants';
import { LocationTablesAccessService } from './location-tables-access.service';

function setup(opts: {
  userId?: string;
  ownerId?: string | null;
  location?: boolean;
  delegation?: string;
  flag?: boolean;
  grant?: { locationId: string; businessId: string };
}) {
  const hasura = {
    executeQuery: jest.fn(async () => ({
      business_locations_by_pk:
        opts.location === false
          ? null
          : {
              id: 'L1',
              business_id: 'B1',
              business: {
                user_id: opts.ownerId === undefined ? 'owner' : opts.ownerId,
              },
            },
    })),
  };
  const user = {
    getUserId: () => opts.userId ?? 'owner',
    resolveContext: () => ({ activeDelegation: opts.delegation }),
  };
  const delegationAccess = {
    resolve: jest.fn(async () => opts.grant ?? { locationId: 'L1', businessId: 'B1' }),
    assertHasPermission: jest.fn(async () => undefined),
  };
  const flag = { isEnabled: jest.fn(async () => opts.flag ?? true) };
  const service = new LocationTablesAccessService(
    hasura as any,
    user as any,
    delegationAccess as any,
    flag as any
  );
  return { service, delegationAccess, flag, hasura };
}

describe('LocationTablesAccessService', () => {
  it('lets the owner in without a delegation check', async () => {
    const { service, delegationAccess } = setup({});
    await expect(service.resolve('L1', 'manage')).resolves.toMatchObject({
      via: 'owner',
      businessId: 'B1',
    });
    expect(delegationAccess.resolve).not.toHaveBeenCalled();
  });

  it('404s an unknown location and 403s anonymous users', async () => {
    await expect(setup({ location: false }).service.resolve('L1', 'read')).rejects.toMatchObject({
      status: 404,
    });
    await expect(setup({ userId: 'anonymous' }).service.resolve('L1', 'read')).rejects.toMatchObject({
      status: 403,
    });
  });

  it('403s a stranger without an active delegation', async () => {
    await expect(setup({ userId: 'x' }).service.resolve('L1', 'read')).rejects.toMatchObject({
      status: 403,
    });
  });

  it('checks orders.read to list and orders.manage to write', async () => {
    const read = setup({ userId: 'd', delegation: 'del-1' });
    await expect(read.service.resolve('L1', 'read')).resolves.toMatchObject({ via: 'delegate' });
    expect(read.delegationAccess.assertHasPermission).toHaveBeenCalledWith(expect.anything(), [
      DELEGATION_PERMISSIONS.ORDERS_READ,
    ]);
    const manage = setup({ userId: 'd', delegation: 'del-1' });
    await manage.service.resolve('L1', 'manage');
    expect(manage.delegationAccess.assertHasPermission).toHaveBeenCalledWith(expect.anything(), [
      DELEGATION_PERMISSIONS.ORDERS_MANAGE,
    ]);
  });

  it('lets the owner through when delegations are off and a header is present', async () => {
    const { service, delegationAccess } = setup({ delegation: 'del-1', flag: false });
    await expect(service.resolve('L1', 'manage')).resolves.toMatchObject({ via: 'owner' });
    expect(delegationAccess.resolve).not.toHaveBeenCalled();
  });

  it('403s a missing user before reading the location', async () => {
    const { service, hasura, delegationAccess } = setup({ userId: '' });
    await expect(service.resolve('L1', 'manage')).rejects.toMatchObject({ status: 403 });
    expect(hasura.executeQuery).not.toHaveBeenCalled();
    expect(delegationAccess.resolve).not.toHaveBeenCalled();
  });

  it('403s a blank delegation header without checking the flag or the grant', async () => {
    const { service, delegationAccess, flag } = setup({ userId: 'd', delegation: '   ' });
    await expect(service.resolve('L1', 'read')).rejects.toMatchObject({ status: 403 });
    expect(delegationAccess.resolve).not.toHaveBeenCalled();
    expect(flag.isEnabled).not.toHaveBeenCalled();
  });

  it('403s a delegate whose grant is for another business at the same location', async () => {
    const { service, delegationAccess } = setup({
      userId: 'd',
      delegation: 'del-1',
      grant: { locationId: 'L1', businessId: 'B-other' },
    });
    await expect(service.resolve('L1', 'manage')).rejects.toMatchObject({ status: 403 });
    expect(delegationAccess.assertHasPermission).not.toHaveBeenCalled();
  });

  it('does not treat a location with no owning user as owned', async () => {
    const { service, delegationAccess } = setup({ userId: 'owner', ownerId: null });
    await expect(service.resolve('L1', 'read')).rejects.toMatchObject({ status: 403 });
    expect(delegationAccess.resolve).not.toHaveBeenCalled();
  });

  it('does not admit a delegate when the permission check fails', async () => {
    const { service, delegationAccess } = setup({ userId: 'd', delegation: 'del-1' });
    delegationAccess.assertHasPermission.mockRejectedValue(
      Object.assign(new Error('Missing permission'), { status: 403 })
    );
    await expect(service.resolve('L1', 'read')).rejects.toMatchObject({ status: 403 });
  });

  it('403s a delegate of another location or when delegations are off', async () => {
    await expect(
      setup({ userId: 'd', delegation: 'del-1', grant: { locationId: 'L2', businessId: 'B1' } }).service.resolve(
        'L1',
        'read'
      )
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      setup({ userId: 'd', delegation: 'del-1', flag: false }).service.resolve('L1', 'read')
    ).rejects.toMatchObject({ status: 403 });
  });
});
