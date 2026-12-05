import { HttpException } from '@nestjs/common';
import { buildPersonaFragments } from '../auth/provisioning/persona-provisioners';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { BusinessesController } from './businesses.controller';
import {
  explicitMainInterestConfirmedAt,
  isBusinessMainInterest,
  normalizeBusinessMainInterest,
  rentsItems,
  sellsItems,
} from './business-focus.util';

const configService = {
  get: (key: string) =>
    key === 'hasura'
      ? { endpoint: 'http://localhost:8080/v1/graphql', adminSecret: 'test' }
      : undefined,
};

describe('business-focus.util', () => {
  const now = new Date('2026-12-04T15:00:00.000Z');

  it.each(['sell_items', 'rent_items', 'both'])('accepts %s', (mi) => {
    expect(isBusinessMainInterest(mi)).toBe(true);
    expect(explicitMainInterestConfirmedAt(mi, now)).toBe(
      '2026-12-04T15:00:00.000Z'
    );
  });

  it.each([undefined, null, '', 'BOTH', 'rent'])(
    'leaves %p unconfirmed so the app asks once',
    (raw) => {
      expect(isBusinessMainInterest(raw)).toBe(false);
      expect(explicitMainInterestConfirmedAt(raw, now)).toBeNull();
      expect(normalizeBusinessMainInterest(raw)).toBe('sell_items');
    }
  );

  it('maps sell and rent chrome for each focus', () => {
    expect([sellsItems('sell_items'), rentsItems('sell_items')]).toEqual([true, false]);
    expect([sellsItems('rent_items'), rentsItems('rent_items')]).toEqual([false, true]);
    expect([sellsItems('both'), rentsItems('both')]).toEqual([true, true]);
  });
});

describe('HasuraSystemService.updateBusinessMainInterest', () => {
  it('saves the focus and stamps main_interest_confirmed_at', async () => {
    const service = new HasuraSystemService(configService as never);
    const executeMutation = jest
      .spyOn(service, 'executeMutation')
      .mockResolvedValue({
        update_businesses_by_pk: {
          id: 'biz-1',
          main_interest: 'both',
          main_interest_confirmed_at: '2026-12-04T15:00:00.000Z',
        },
      });
    const business = await service.updateBusinessMainInterest('biz-1', 'both');
    const [mutation, variables] = executeMutation.mock.calls[0] as [string, any];
    expect(mutation).toContain('update_businesses_by_pk');
    expect(variables.id).toBe('biz-1');
    expect(variables.set).toEqual({
      main_interest: 'both',
      main_interest_confirmed_at: expect.any(String),
    });
    expect(Number.isNaN(Date.parse(variables.set.main_interest_confirmed_at))).toBe(false);
    expect(business?.main_interest).toBe('both');
  });
});

describe('HasuraSystemService.insertUserWithPersonas business focus', () => {
  function serviceWithInsertSpy() {
    const service = new HasuraSystemService(configService as never);
    const executeMutation = jest.spyOn(service, 'executeMutation').mockResolvedValue({
      insert_users_one: {
        id: 'user-1',
        first_name: 'Ada',
        last_name: 'Lovelace',
        user_type_id: 'business',
        business: { id: 'biz-1', main_interest: 'both' },
      },
    });
    return { service, executeMutation };
  }

  it('stamps main_interest_confirmed_at when the caller sent a focus', async () => {
    const { service, executeMutation } = serviceWithInsertSpy();
    await service.insertUserWithPersonas({
      first_name: 'Ada',
      last_name: 'Lovelace',
      personas: ['business'],
      business_name: 'Ada Rentals',
      main_interest: 'both',
      main_interest_confirmed: true,
    });
    const [mutation, variables] = executeMutation.mock.calls[0] as [string, any];
    expect(mutation).toContain(
      'main_interest_confirmed_at: $main_interest_confirmed_at'
    );
    expect(variables.main_interest).toBe('both');
    expect(variables.main_interest_confirmed_at).toEqual(expect.any(String));
  });

  it('leaves the focus unconfirmed when the caller sent none', async () => {
    const { service, executeMutation } = serviceWithInsertSpy();
    await service.insertUserWithPersonas({
      first_name: 'Ada',
      last_name: 'Lovelace',
      personas: ['business'],
      business_name: 'Ada Shop',
      main_interest: 'sell_items',
    });
    const [mutation, variables] = executeMutation.mock.calls[0] as [string, any];
    expect(mutation).not.toContain('$main_interest_confirmed_at');
    expect(variables.main_interest_confirmed_at).toBeUndefined();
  });
});

describe('buildPersonaFragments business focus', () => {
  it('stamps main_interest_confirmed_at on signup with an explicit focus', () => {
    const [frag] = buildPersonaFragments({
      personas: ['business'],
      business_name: 'Acme',
      main_interest: 'rent_items',
      main_interest_confirmed: true,
    });
    expect(frag.vars.main_interest).toBe('rent_items');
    expect(frag.vars.main_interest_confirmed_at).toEqual(expect.any(String));
    expect(frag.objectField).toContain(
      'main_interest_confirmed_at: $main_interest_confirmed_at'
    );
    expect(frag.returnSel).toContain('main_interest_confirmed_at');
  });

  it('does not stamp when signup sent no focus', () => {
    const [frag] = buildPersonaFragments({
      personas: ['business'],
      business_name: 'Acme',
    });
    expect(frag.vars.main_interest).toBe('sell_items');
    expect(frag.vars).not.toHaveProperty('main_interest_confirmed_at');
    expect(frag.objectField).not.toContain('$main_interest_confirmed_at');
  });
});

describe('BusinessesController.updateMyFocus', () => {
  function build(user: unknown) {
    const hasuraUserService = { getUser: jest.fn().mockResolvedValue(user) };
    const hasuraSystemService = {
      updateBusinessMainInterest: jest.fn().mockResolvedValue({
        id: 'biz-1',
        main_interest: 'both',
        main_interest_confirmed_at: '2026-12-04T15:00:00.000Z',
      }),
    };
    const controller = new BusinessesController(
      {} as never,
      hasuraUserService as never,
      hasuraSystemService as never,
      {} as never
    );
    return { controller, hasuraSystemService };
  }

  const businessUser = {
    id: 'u1',
    active_persona: 'business',
    business: { id: 'biz-1' },
  };

  it('saves the focus for the acting business', async () => {
    const { controller, hasuraSystemService } = build(businessUser);
    const res = await controller.updateMyFocus({} as never, {
      main_interest: 'both',
    });
    expect(hasuraSystemService.updateBusinessMainInterest).toHaveBeenCalledWith(
      'biz-1',
      'both'
    );
    expect(res.success).toBe(true);
    expect(res.business?.main_interest_confirmed_at).toBe(
      '2026-12-04T15:00:00.000Z'
    );
  });

  it('rejects users not acting as a business', async () => {
    const { controller, hasuraSystemService } = build({
      ...businessUser,
      active_persona: 'client',
    });
    await expect(
      controller.updateMyFocus({} as never, { main_interest: 'both' })
    ).rejects.toMatchObject({ status: 403 });
    expect(hasuraSystemService.updateBusinessMainInterest).not.toHaveBeenCalled();
  });

  it('rejects an invalid focus', async () => {
    const { controller } = build(businessUser);
    await expect(
      controller.updateMyFocus({} as never, { main_interest: 'rent' as never })
    ).rejects.toBeInstanceOf(HttpException);
  });
});
