import { ConflictException, NotFoundException } from '@nestjs/common';
import { BusinessAccountTypeService } from './business-account-type.service';

describe('BusinessAccountTypeService', () => {
  function buildService(
    business: Record<string, unknown> | null,
    countryCode: string | null = 'CA'
  ) {
    const executeQuery = jest.fn(async (query: string) => {
      if (query.includes('GetBusinessAccountTypeById')) {
        return { businesses_by_pk: business };
      }
      return { businesses: business ? [business] : [] };
    });
    const executeMutation = jest.fn(
      async (
        _mutation: string,
        vars: {
          accountType: string;
          lockedUntil: string | null;
          id: string;
        }
      ) => ({
        update_businesses_by_pk: {
          id: vars.id,
          account_type: vars.accountType,
          account_type_locked_until: vars.lockedUntil,
        },
        insert_business_account_type_history_one: { id: 'hist-1' },
      })
    );

    const agreementProvider = {
      getBusinessCountryCode: jest.fn().mockResolvedValue(countryCode),
    };

    const service = new BusinessAccountTypeService(
      {
        executeQuery,
        executeMutation,
      } as never,
      agreementProvider as never
    );

    return { service, executeQuery, executeMutation };
  }

  it('blocks self-serve changes while the plan lock is active', async () => {
    const lockedUntil = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const { service, executeMutation } = buildService({
      id: 'biz-1',
      account_type: 'STANDARD',
      account_type_locked_until: lockedUntil,
    });

    try {
      await service.selfServeChange('user-1', 'PREMIUM');
      fail('Expected plan lock conflict');
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(ConflictException);
      expect((error as ConflictException).getResponse()).toEqual(
        expect.objectContaining({ lockedUntil })
      );
    }

    expect(executeMutation).not.toHaveBeenCalled();
  });

  it('applies a 30-day lock on self-serve plan changes', async () => {
    const { service, executeMutation } = buildService({
      id: 'biz-1',
      account_type: 'STANDARD',
      account_type_locked_until: null,
    });
    const before = Date.now();

    const result = await service.selfServeChange('user-1', 'ELITE');

    expect(result.accountType).toBe('ELITE');
    expect(result.commissionPercentage).toBe(20);
    // Store pickup / eat-in rate: 6 % for every plan and country.
    expect(result.pickupCommissionPercentage).toBe(6);
    expect(result.plans).toEqual(
      expect.arrayContaining([
        { id: 'STANDARD', commissionPercent: 12 },
        { id: 'ELITE', commissionPercent: 20 },
      ])
    );
    expect(executeMutation).toHaveBeenCalledWith(
      expect.stringContaining('UpdateBusinessAccountType'),
      expect.objectContaining({
        id: 'biz-1',
        accountType: 'ELITE',
        toType: 'ELITE',
        fromType: 'STANDARD',
        changedBy: 'user-1',
        source: 'self_serve',
      })
    );
    const lockedUntil = new Date(
      executeMutation.mock.calls[0][1].lockedUntil
    ).getTime();
    const expected = before + 30 * 24 * 60 * 60 * 1000;
    expect(Math.abs(lockedUntil - expected)).toBeLessThan(5000);
  });

  it('returns CM plan rates for Cameroon businesses', async () => {
    const { service } = buildService(
      {
        id: 'biz-cm',
        account_type: 'STANDARD',
        account_type_locked_until: null,
      },
      'CM'
    );

    const result = await service.selfServeChange('user-1', 'STANDARD');

    expect(result.commissionPercentage).toBe(7);
    expect(result.pickupCommissionPercentage).toBe(6);
    expect(result.countryCode).toBe('CM');
    expect(result.plans).toEqual([
      { id: 'STANDARD', commissionPercent: 7 },
      { id: 'PREMIUM', commissionPercent: 12 },
      { id: 'ELITE', commissionPercent: 15 },
    ]);
  });

  it('returns the current plan without mutating when type is unchanged', async () => {
    const { service, executeMutation } = buildService({
      id: 'biz-1',
      account_type: 'PREMIUM',
      account_type_locked_until: null,
    });

    const result = await service.selfServeChange('user-1', 'PREMIUM');

    expect(result).toEqual(
      expect.objectContaining({
        accountType: 'PREMIUM',
        commissionPercentage: 15,
        lockedUntil: null,
        countryCode: 'CA',
      })
    );
    expect(executeMutation).not.toHaveBeenCalled();
  });

  it('lets admins change plans without applying a lock window', async () => {
    const { service, executeMutation } = buildService({
      id: 'biz-1',
      account_type: 'STANDARD',
      account_type_locked_until: new Date().toISOString(),
    });

    const result = await service.adminChange(
      'biz-1',
      'PREMIUM',
      'admin-1',
      'manual upgrade'
    );

    expect(result).toEqual(
      expect.objectContaining({
        accountType: 'PREMIUM',
        commissionPercentage: 15,
        lockedUntil: null,
      })
    );
    expect(executeMutation).toHaveBeenCalledWith(
      expect.stringContaining('UpdateBusinessAccountType'),
      expect.objectContaining({
        source: 'admin',
        changedBy: 'admin-1',
        reason: 'manual upgrade',
        lockedUntil: null,
      })
    );
  });

  it('throws when the business cannot be found', async () => {
    const { service } = buildService(null);

    await expect(service.selfServeChange('user-missing', 'ELITE')).rejects.toBeInstanceOf(
      NotFoundException
    );
    await expect(
      service.adminChange('biz-missing', 'ELITE', 'admin-1')
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
