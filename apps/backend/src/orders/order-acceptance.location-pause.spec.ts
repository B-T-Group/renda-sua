import { HttpStatus } from '@nestjs/common';
import { OrderAcceptanceService } from './order-acceptance.service';

describe('OrderAcceptanceService location pause', () => {
  function buildService() {
    const svc = Object.create(
      OrderAcceptanceService.prototype
    ) as OrderAcceptanceService & Record<string, any>;
    svc.logger = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };
    svc.hasura = {
      executeQuery: jest.fn(),
      executeMutation: jest.fn().mockResolvedValue({}),
    };
    svc.catalogCache = {
      incrementGeneration: jest.fn().mockResolvedValue(undefined),
    };
    return svc;
  }

  const openLocation = {
    business_id: 'biz-1',
    accepting_orders: true,
    paused_until: null,
    address: { country: 'CM' },
  };

  it('pauses only this location and invalidates the catalog', async () => {
    const svc = buildService();
    svc.hasura.executeQuery.mockResolvedValue({
      business_locations_by_pk: openLocation,
    });

    await svc.pauseLocation('loc-1', '15m');

    expect(svc.hasura.executeMutation).toHaveBeenCalledWith(
      expect.stringContaining('PauseLoc'),
      expect.objectContaining({ id: 'loc-1' })
    );
    const until = svc.hasura.executeMutation.mock.calls[0][1].until as string;
    expect(Date.parse(until)).toBeGreaterThan(Date.now());
    expect(svc.catalogCache.incrementGeneration).toHaveBeenCalledWith('global');
  });

  it('resumes only this location', async () => {
    const svc = buildService();
    svc.hasura.executeQuery.mockResolvedValue({
      business_locations_by_pk: {
        ...openLocation,
        accepting_orders: false,
      },
    });

    await svc.resumeLocation('loc-1');

    expect(svc.hasura.executeMutation).toHaveBeenCalledWith(
      expect.stringContaining('ResumeLoc'),
      { id: 'loc-1' }
    );
    expect(svc.catalogCache.incrementGeneration).toHaveBeenCalledWith('global');
  });

  it('treats a paused location as closed while the business stays open', async () => {
    const svc = buildService();
    svc.hasura.executeQuery.mockImplementation(async (query: string) => {
      if (query.includes('LocPause')) {
        return {
          business_locations_by_pk: {
            ...openLocation,
            accepting_orders: false,
            paused_until: new Date(Date.now() + 60_000).toISOString(),
          },
        };
      }
      if (query.includes('BizAccepting')) {
        return {
          businesses_by_pk: {
            can_accept_orders: true,
            accepting_orders: true,
            paused_until: null,
            lifecycle_status: 'active',
          },
        };
      }
      return {};
    });

    await expect(svc.isLocationAcceptingOrders('loc-1')).resolves.toBe(false);
    expect(svc.hasura.executeMutation).not.toHaveBeenCalled();
  });

  it('auto-resumes a location after its pause expires', async () => {
    const svc = buildService();
    svc.hasura.executeQuery.mockImplementation(async (query: string) => {
      if (query.includes('LocPause')) {
        return {
          business_locations_by_pk: {
            ...openLocation,
            accepting_orders: false,
            paused_until: '2020-01-01T00:00:00.000Z',
          },
        };
      }
      if (query.includes('BizAccepting')) {
        return {
          businesses_by_pk: {
            can_accept_orders: true,
            accepting_orders: true,
            paused_until: null,
            lifecycle_status: 'active',
          },
        };
      }
      return {};
    });

    await expect(svc.isLocationAcceptingOrders('loc-1')).resolves.toBe(true);
    expect(svc.hasura.executeMutation).toHaveBeenCalledWith(
      expect.stringContaining('ResumeLoc'),
      { id: 'loc-1' }
    );
  });

  it('keeps a location closed while the business pause is active', async () => {
    const svc = buildService();
    svc.hasura.executeQuery.mockImplementation(async (query: string) => {
      if (query.includes('LocPause')) {
        return { business_locations_by_pk: openLocation };
      }
      if (query.includes('BizAccepting')) {
        return {
          businesses_by_pk: {
            can_accept_orders: true,
            accepting_orders: false,
            paused_until: new Date(Date.now() + 60_000).toISOString(),
            lifecycle_status: 'active',
          },
        };
      }
      return {};
    });

    await expect(svc.isLocationAcceptingOrders('loc-1')).resolves.toBe(false);
  });

  it('rejects unusable restaurant hours before confirming them', async () => {
    const svc = buildService();
    svc.hasura.executeQuery.mockResolvedValue({
      business_locations_by_pk: {
        id: 'loc-1',
        business_id: 'biz-1',
        is_restaurant: true,
      },
    });

    await expect(
      svc.updateLocationHours('loc-1', 'biz-1', {
        monday: { open: '09:00' },
      })
    ).rejects.toMatchObject({ status: HttpStatus.BAD_REQUEST });
    expect(svc.hasura.executeMutation).not.toHaveBeenCalled();
  });

  it('confirms usable restaurant hours for the owning business', async () => {
    const svc = buildService();
    svc.hasura.executeQuery.mockResolvedValue({
      business_locations_by_pk: {
        id: 'loc-1',
        business_id: 'biz-1',
        is_restaurant: true,
      },
    });
    const hours = {
      monday: { open: '09:00', close: '17:00' },
      tuesday: { closed: true },
      wednesday: { closed: true },
      thursday: { closed: true },
      friday: { closed: true },
      saturday: { closed: true },
      sunday: { closed: true },
    };

    await svc.updateLocationHours('loc-1', 'biz-1', hours);

    expect(svc.hasura.executeMutation).toHaveBeenCalledWith(
      expect.stringContaining('hours_confirmed: true'),
      { id: 'loc-1', hours }
    );
  });
});
