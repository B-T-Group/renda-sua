import { HttpException, HttpStatus } from '@nestjs/common';

jest.mock('../addresses/addresses.service', () => ({
  AddressesService: jest.fn(),
}));
jest.mock('../agents/agent-referrals.service', () => ({
  AgentReferralsService: jest.fn(),
}));
jest.mock('../business-referrals/business-referrals.service', () => ({
  BusinessReferralsService: jest.fn(),
}));
jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class NotificationsService {},
}));
jest.mock('../hasura/hasura-system.service', () => ({
  HasuraSystemService: jest.fn(),
}));
jest.mock('../hasura/hasura-user.service', () => ({
  HasuraUserService: jest.fn(),
}));

import { UsersController } from './users.controller';

describe('UsersController', () => {
  let controller: UsersController;
  let hasuraUserService: {
    getUser: jest.Mock;
    getUserId: jest.Mock;
    executeMutation: jest.Mock;
  };
  let hasuraSystemService: {
    executeQuery: jest.Mock;
    executeMutation: jest.Mock;
  };
  let addressesService: {
    resolveSourceAddressForPersonaSeed: jest.Mock;
    seedDefaultAddressForNewPersona: jest.Mock;
  };
  let businessReferralsService: {
    resolveBusinessReferralCode: jest.Mock;
    getBusinessInsertReferralFields: jest.Mock;
    notifyAgentOfBusinessReferral: jest.Mock;
  };
  let businessContractsService: {
    ensureContractForBusiness: jest.Mock;
  };
  let auth0Service: { ensureAllowedRolesForPersonas: jest.Mock };

  const currentUser = {
    id: 'user-123',
    email: 'current@example.com',
    email_verified: false,
    first_name: 'Current',
    last_name: 'User',
    phone_number: '+237691234567',
    phone_number_verified: false,
    preferred_language: 'en',
    timezone: 'Africa/Douala',
  };
  const ctx = { userId: currentUser.id } as any;

  beforeEach(() => {
    hasuraUserService = {
      getUser: jest.fn().mockResolvedValue(currentUser),
      getUserId: jest.fn().mockReturnValue(currentUser.id),
      executeMutation: jest.fn(),
    };
    hasuraSystemService = {
      executeQuery: jest.fn(),
      executeMutation: jest.fn(),
    };
    addressesService = {
      resolveSourceAddressForPersonaSeed: jest.fn().mockResolvedValue(null),
      seedDefaultAddressForNewPersona: jest.fn().mockResolvedValue(undefined),
    };
    businessReferralsService = {
      resolveBusinessReferralCode: jest.fn().mockResolvedValue(null),
      getBusinessInsertReferralFields: jest.fn().mockReturnValue({}),
      notifyAgentOfBusinessReferral: jest.fn().mockResolvedValue(undefined),
    };
    businessContractsService = {
      ensureContractForBusiness: jest.fn().mockResolvedValue(undefined),
    };
    auth0Service = {
      ensureAllowedRolesForPersonas: jest.fn().mockResolvedValue([]),
    };
    controller = new UsersController(
      hasuraUserService as any,
      hasuraSystemService as any,
      auth0Service as any,
      addressesService as any,
      {} as any,
      {} as any,
      { creditAgentReferralIfPresent: jest.fn(), getAgentInsertReferralFields: jest.fn().mockReturnValue({}), creditResolvedAgentReferral: jest.fn() } as any,
      businessReferralsService as any,
      {
        resolveReferrerUserId: jest.fn().mockResolvedValue(null),
        awardBusinessReferred: jest.fn().mockResolvedValue(null),
        awardAgentReferred: jest.fn().mockResolvedValue(null),
      } as any,
      {} as any,
      {
        getUserCountryCode: jest.fn().mockResolvedValue(null),
        resolveRailForCountry: jest.fn(),
      } as any,
      businessContractsService as any,
      {} as any,
      {
        ensureFromContactPhone: jest.fn().mockResolvedValue(null),
        ensureAndLinkContactPhoneToLocation: jest
          .fn()
          .mockResolvedValue(undefined),
      } as any,
      { claimSlotIfAvailable: jest.fn().mockResolvedValue(undefined) } as any,
      { isEnabled: jest.fn().mockResolvedValue(false) } as any,
      { listActiveForUser: jest.fn(), resolve: jest.fn() } as any
    );
  });

  describe('addPersona', () => {
    const sourceAddress = {
      id: 'addr-1',
      address_line_1: '123 Main St',
      city: 'Douala',
      state: 'Littoral',
      postal_code: '',
      country: 'CM',
      is_primary: true,
    };

    it('seeds client address when active persona has an address', async () => {
      hasuraUserService.getUser.mockResolvedValue({
        ...currentUser,
        user_type_id: 'agent',
        agent: { id: 'agent-1' },
        personas: ['agent'],
      });
      addressesService.resolveSourceAddressForPersonaSeed.mockResolvedValue(
        sourceAddress
      );
      hasuraSystemService.executeMutation.mockResolvedValue({
        insert_clients_one: { id: 'client-new' },
      });

      await expect(
        controller.addPersona(ctx, 'client', {})
      ).resolves.toEqual({
        success: true,
        client: { id: 'client-new' },
      });

      expect(
        addressesService.resolveSourceAddressForPersonaSeed
      ).toHaveBeenCalledWith(currentUser.id, expect.objectContaining({ agent: { id: 'agent-1' } }));
      expect(
        addressesService.seedDefaultAddressForNewPersona
      ).toHaveBeenCalledWith(
        currentUser.id,
        'client-new',
        'client',
        sourceAddress
      );
    });

    it('does not seed when active persona has no address', async () => {
      hasuraUserService.getUser.mockResolvedValue({
        ...currentUser,
        user_type_id: 'agent',
        agent: { id: 'agent-1' },
        personas: ['agent'],
      });
      addressesService.resolveSourceAddressForPersonaSeed.mockResolvedValue(null);
      hasuraSystemService.executeMutation.mockResolvedValue({
        insert_clients_one: { id: 'client-new' },
      });

      await controller.addPersona(ctx, 'client', {});

      expect(
        addressesService.seedDefaultAddressForNewPersona
      ).not.toHaveBeenCalled();
    });

    it('seeds business address and location name from business name', async () => {
      hasuraUserService.getUser.mockResolvedValue({
        ...currentUser,
        user_type_id: 'client',
        client: { id: 'client-1' },
        personas: ['client'],
      });
      addressesService.resolveSourceAddressForPersonaSeed.mockResolvedValue(
        sourceAddress
      );
      hasuraSystemService.executeMutation.mockResolvedValue({
        insert_businesses_one: { id: 'biz-new', name: 'Shop' },
      });

      await controller.addPersona(ctx, 'business', {
        name: 'Shop',
        main_interest: 'sell_items',
      });

      expect(
        addressesService.seedDefaultAddressForNewPersona
      ).toHaveBeenCalledWith(
        currentUser.id,
        'biz-new',
        'business',
        sourceAddress,
        'Shop'
      );
    });

    it('forwards validated location setup fields when adding business persona', async () => {
      hasuraUserService.getUser.mockResolvedValue({
        ...currentUser,
        user_type_id: 'client',
        client: { id: 'client-1' },
        personas: ['client'],
      });
      addressesService.resolveSourceAddressForPersonaSeed.mockResolvedValue(
        sourceAddress
      );
      hasuraSystemService.executeMutation.mockResolvedValue({
        insert_businesses_one: { id: 'biz-new', name: 'Chez Amina' },
      });

      await controller.addPersona(ctx, 'business', {
        name: 'Chez Amina',
        main_interest: 'sell_items',
        is_restaurant: true,
        commission_pricing_mode: 'included_in_price',
        operating_hours: {
          monday: { closed: false, open: '9:00', close: '21:00' },
          sunday: { closed: true },
        },
      });

      expect(
        addressesService.seedDefaultAddressForNewPersona
      ).toHaveBeenCalledWith(
        currentUser.id,
        'biz-new',
        'business',
        sourceAddress,
        'Chez Amina',
        {
          is_restaurant: true,
          commission_pricing_mode: 'included_in_price',
          operating_hours: {
            monday: { closed: false, open: '09:00', close: '21:00' },
            sunday: { closed: true },
          },
          hours_confirmed: true,
        }
      );
    });

    it('rejects invalid commission_pricing_mode or operating_hours before creating business row', async () => {
      hasuraUserService.getUser.mockResolvedValue({
        ...currentUser,
        user_type_id: 'client',
        client: { id: 'client-1' },
        personas: ['client'],
      });
      addressesService.resolveSourceAddressForPersonaSeed.mockResolvedValue(
        sourceAddress
      );

      await expect(
        controller.addPersona(ctx, 'business', {
          name: 'Chez Amina',
          commission_pricing_mode: 'bad_mode' as any,
        })
      ).rejects.toThrow(HttpException);

      await expect(
        controller.addPersona(ctx, 'business', {
          name: 'Chez Amina',
          is_restaurant: true,
          operating_hours: { monday: { closed: true } },
        })
      ).rejects.toThrow(HttpException);

      expect(hasuraSystemService.executeMutation).not.toHaveBeenCalled();
    });

    it('skips insert and seed when client persona already exists', async () => {
      hasuraUserService.getUser.mockResolvedValue({
        ...currentUser,
        user_type_id: 'client',
        client: { id: 'client-1' },
        personas: ['client'],
      });

      await expect(controller.addPersona(ctx, 'client', {})).resolves.toEqual({
        success: true,
        client: { id: 'client-1' },
      });

      expect(hasuraSystemService.executeMutation).not.toHaveBeenCalled();
      expect(
        addressesService.resolveSourceAddressForPersonaSeed
      ).not.toHaveBeenCalled();
    });

    it('rolls back a new persona when address seeding fails', async () => {
      hasuraUserService.getUser.mockResolvedValue({
        ...currentUser,
        user_type_id: 'agent',
        agent: { id: 'agent-1' },
        personas: ['agent'],
      });
      addressesService.resolveSourceAddressForPersonaSeed.mockResolvedValue(
        sourceAddress
      );
      hasuraSystemService.executeMutation
        .mockResolvedValueOnce({ insert_clients_one: { id: 'client-new' } })
        .mockResolvedValueOnce({ delete_clients_by_pk: { id: 'client-new' } });
      addressesService.seedDefaultAddressForNewPersona.mockRejectedValue(
        new Error('seed failed')
      );

      await expect(controller.addPersona(ctx, 'client', {})).rejects.toThrow(
        new HttpException(
          { success: false, error: 'seed failed' },
          HttpStatus.BAD_REQUEST
        )
      );
      expect(hasuraSystemService.executeMutation).toHaveBeenNthCalledWith(
        2,
        expect.stringContaining('delete_clients_by_pk'),
        { id: 'client-new' }
      );
    });
  });

  describe('session roles follow the real profiles', () => {
    const auth0User = { sub: 'auth0|abc' };
    const clientOnly = {
      ...currentUser,
      user_type_id: 'client',
      client: { id: 'client-1' },
      personas: ['client'],
    };

    it('adds the business role to Auth0 right after a business is added', async () => {
      hasuraUserService.getUser.mockResolvedValue({
        ...clientOnly,
        business: { id: 'biz-1' },
        personas: ['client', 'business'],
      });
      await controller.addPersona(ctx, 'business', {}, auth0User);
      expect(auth0Service.ensureAllowedRolesForPersonas).toHaveBeenCalledWith({
        auth0Sub: 'auth0|abc',
        personas: expect.arrayContaining(['client', 'business']),
        force: true,
      });
    });

    it('never fails the request when the Auth0 sync fails', async () => {
      auth0Service.ensureAllowedRolesForPersonas.mockRejectedValue(
        new Error('auth0 down')
      );
      hasuraUserService.getUser.mockResolvedValue(clientOnly);
      await expect(
        controller.addPersona(ctx, 'client', {}, auth0User)
      ).resolves.toEqual({ success: true, client: { id: 'client-1' } });
    });

    it('does nothing without a verified Auth0 sub', async () => {
      hasuraUserService.getUser.mockResolvedValue(clientOnly);
      await controller.addPersona(ctx, 'client', {});
      expect(auth0Service.ensureAllowedRolesForPersonas).not.toHaveBeenCalled();
    });

    it('heals on /me only when the token misses a profile the user has', async () => {
      const heal = (allowed: string[] | undefined, personas: string[]) =>
        (controller as any).healStaleSessionRoles(
          { ...ctx, jwtAllowedRoles: allowed },
          auth0User,
          personas
        );
      heal(['user', 'client'], ['client', 'business']);
      await Promise.resolve();
      expect(auth0Service.ensureAllowedRolesForPersonas).toHaveBeenCalledTimes(1);
      expect(auth0Service.ensureAllowedRolesForPersonas).toHaveBeenLastCalledWith({
        auth0Sub: 'auth0|abc',
        personas: ['client', 'business'],
        force: false,
      });
      heal(['user', 'client', 'business'], ['client', 'business']);
      heal(undefined, ['client', 'business']);
      heal([], ['client', 'business']);
      await Promise.resolve();
      expect(auth0Service.ensureAllowedRolesForPersonas).toHaveBeenCalledTimes(1);
    });
  });

  describe('updateCurrentUser', () => {
    it('blocks changing a verified phone number from profile settings', async () => {
      hasuraUserService.getUser.mockResolvedValue({
        ...currentUser,
        phone_number_verified: true,
      });

      await expect(
        controller.updateCurrentUser(ctx, {
          firstName: 'Current',
          lastName: 'User',
          phoneNumber: '+237600000002',
        })
      ).rejects.toThrow(
        new HttpException(
          {
            success: false,
            error:
              'Phone number is verified and cannot be changed from profile settings.',
          },
          HttpStatus.BAD_REQUEST
        )
      );
      expect(hasuraUserService.executeMutation).not.toHaveBeenCalled();
    });

    it('clears phone verification when an unverified phone changes', async () => {
      const updatedUser = {
        ...currentUser,
        phone_number: '+237692345678',
        phone_number_verified: false,
      };
      hasuraSystemService.executeQuery.mockResolvedValue({ users: [] });
      hasuraSystemService.executeMutation.mockResolvedValue({
        update_users_by_pk: updatedUser,
      });

      await expect(
        controller.updateCurrentUser(ctx, {
          firstName: 'Current',
          lastName: 'User',
          phoneNumber: ' +237692345678 ',
          preferredLanguage: 'fr',
        })
      ).resolves.toEqual({ success: true, user: updatedUser });
      expect(hasuraUserService.executeMutation).not.toHaveBeenCalled();
      const [mutation, variables] = hasuraSystemService.executeMutation.mock.calls[0];
      const setClause = String(mutation).match(/_set:\s*\{[^}]+\}/)?.[0] ?? '';
      expect(setClause).toContain('phone_number: $phone_number');
      expect(setClause).not.toContain('phone_number_verified');
      expect(variables).toEqual(
        expect.objectContaining({
          phone_number: '+237692345678',
          preferred_language: 'fr',
        })
      );
      expect(variables).not.toHaveProperty('phone_number_verified');
    });

    it('rejects a profile phone change to a number another account uses', async () => {
      hasuraSystemService.executeQuery.mockResolvedValue({
        users: [{ id: 'other-user' }],
      });

      await expect(
        controller.updateCurrentUser(ctx, {
          firstName: 'Current',
          lastName: 'User',
          phoneNumber: '+237699999999',
        })
      ).rejects.toThrow(
        new HttpException(
          { success: false, error: 'Phone number is already in use' },
          HttpStatus.CONFLICT
        )
      );
      expect(hasuraSystemService.executeMutation).not.toHaveBeenCalled();
      expect(hasuraUserService.executeMutation).not.toHaveBeenCalled();
    });

    it('saves a name without writing the phone or its verified flag', async () => {
      hasuraUserService.executeMutation.mockResolvedValue({
        update_users_by_pk: currentUser,
      });

      await expect(
        controller.updateCurrentUser(ctx, {
          firstName: 'New',
          lastName: 'Name',
        })
      ).resolves.toEqual({ success: true, user: currentUser });
      const [mutation, variables] = hasuraUserService.executeMutation.mock.calls[0];
      const setClause = String(mutation).match(/_set:\s*\{[^}]+\}/)?.[0] ?? '';
      expect(setClause).not.toContain('phone_number');
      expect(variables).not.toHaveProperty('phone_number');
      expect(variables).not.toHaveProperty('phone_number_verified');
    });
  });

  describe('updateCurrentUserPhone', () => {
    it('blocks changing a verified phone number', async () => {
      hasuraUserService.getUser.mockResolvedValue({
        ...currentUser,
        phone_number_verified: true,
      });

      await expect(
        controller.updateCurrentUserPhone(ctx,{ phoneNumber: '+237692345678' })
      ).rejects.toThrow(
        new HttpException(
          {
            success: false,
            error:
              'Phone number is verified and cannot be changed from profile settings.',
          },
          HttpStatus.BAD_REQUEST
        )
      );
      expect(hasuraUserService.executeMutation).not.toHaveBeenCalled();
    });

    it('returns current user when phone is unchanged', async () => {
      await expect(
        controller.updateCurrentUserPhone(ctx,{ phoneNumber: ' +237691234567 ' })
      ).resolves.toEqual({ success: true, user: currentUser });
      expect(hasuraSystemService.executeQuery).not.toHaveBeenCalled();
      expect(hasuraUserService.executeMutation).not.toHaveBeenCalled();
    });

    it('persists phone when unverified and number changes', async () => {
      const updatedUser = {
        ...currentUser,
        phone_number: '+237692345678',
        phone_number_verified: false,
      };
      hasuraSystemService.executeQuery.mockResolvedValue({ users: [] });
      hasuraSystemService.executeMutation.mockResolvedValue({
        update_users_by_pk: updatedUser,
      });

      await expect(
        controller.updateCurrentUserPhone(ctx,{ phoneNumber: '+237692345678' })
      ).resolves.toEqual({ success: true, user: updatedUser });
      expect(hasuraSystemService.executeQuery).toHaveBeenCalledWith(
        expect.stringContaining('PhoneTakenExclude'),
        { phone: '+237692345678', excludeId: currentUser.id }
      );
      expect(hasuraUserService.executeMutation).not.toHaveBeenCalled();
      const [mutation, variables] = hasuraSystemService.executeMutation.mock.calls[0];
      const setClause = String(mutation).match(/_set:\s*\{[^}]+\}/)?.[0] ?? '';
      expect(setClause).toContain('phone_number: $phone_number');
      expect(setClause).not.toContain('phone_number_verified');
      expect(variables).toEqual(
        expect.objectContaining({ phone_number: '+237692345678' })
      );
      expect(variables).not.toHaveProperty('phone_number_verified');
    });

    it('rejects when phone is already used by another user', async () => {
      hasuraSystemService.executeQuery.mockResolvedValue({
        users: [{ id: 'other-user' }],
      });

      await expect(
        controller.updateCurrentUserPhone(ctx,{ phoneNumber: '+237699999999' })
      ).rejects.toThrow(
        new HttpException(
          { success: false, error: 'Phone number is already in use' },
          HttpStatus.CONFLICT
        )
      );
      expect(hasuraUserService.executeMutation).not.toHaveBeenCalled();
    });

    it('rejects empty phone', async () => {
      await expect(controller.updateCurrentUserPhone(ctx,{ phoneNumber: '  ' })).rejects.toThrow(
        new HttpException(
          { success: false, error: 'Phone number is required' },
          HttpStatus.BAD_REQUEST
        )
      );
    });

    it.each(['+237123', '+23488888888888'])(
      'rejects invalid phone number %s with 400 before any lookup or save',
      async (phoneNumber) => {
        await expect(
          controller.updateCurrentUserPhone(ctx, { phoneNumber })
        ).rejects.toThrow(
          new HttpException(
            {
              success: false,
              error: 'Please enter a valid phone number for the selected country.',
            },
            HttpStatus.BAD_REQUEST
          )
        );
        expect(hasuraSystemService.executeQuery).not.toHaveBeenCalled();
        expect(hasuraUserService.executeMutation).not.toHaveBeenCalled();
      }
    );
  });

  describe('updateCurrentUserEmail', () => {
    it('normalizes and persists an available email as unverified', async () => {
      const updatedUser = {
        ...currentUser,
        email: 'new@example.com',
        email_verified: false,
      };
      hasuraSystemService.executeQuery.mockResolvedValue({ users: [] });
      hasuraSystemService.executeMutation.mockResolvedValue({
        update_users_by_pk: updatedUser,
      });

      await expect(
        controller.updateCurrentUserEmail(ctx, { email: ' New@Example.COM ' })
      ).resolves.toEqual({ success: true, user: updatedUser });
      expect(hasuraSystemService.executeQuery).toHaveBeenCalledWith(
        expect.stringContaining('EmailTakenExclude'),
        { email: 'new@example.com', excludeId: currentUser.id }
      );
      expect(hasuraSystemService.executeMutation).toHaveBeenCalledWith(
        expect.stringContaining('email_verified: false'),
        { id: currentUser.id, email: 'new@example.com' }
      );
    });

    it('returns the current user without writes when email is unchanged', async () => {
      await expect(
        controller.updateCurrentUserEmail(ctx, { email: ' Current@Example.COM ' })
      ).resolves.toEqual({ success: true, user: currentUser });
      expect(hasuraSystemService.executeQuery).not.toHaveBeenCalled();
      expect(hasuraUserService.executeMutation).not.toHaveBeenCalled();
    });

    it('blocks changing a verified email before checking conflicts', async () => {
      hasuraUserService.getUser.mockResolvedValue({
        ...currentUser,
        email_verified: true,
      });

      await expect(
        controller.updateCurrentUserEmail(ctx, { email: 'new@example.com' })
      ).rejects.toThrow(
        new HttpException(
          {
            success: false,
            error: 'Email is verified and cannot be changed from profile settings.',
          },
          HttpStatus.BAD_REQUEST
        )
      );
      expect(hasuraSystemService.executeQuery).not.toHaveBeenCalled();
      expect(hasuraUserService.executeMutation).not.toHaveBeenCalled();
    });

    it('rejects emails already used by another user', async () => {
      hasuraSystemService.executeQuery.mockResolvedValue({
        users: [{ id: 'other-user' }],
      });

      await expect(
        controller.updateCurrentUserEmail(ctx, { email: 'taken@example.com' })
      ).rejects.toThrow(
        new HttpException(
          { success: false, error: 'Email is already taken' },
          HttpStatus.CONFLICT
        )
      );
      expect(hasuraUserService.executeMutation).not.toHaveBeenCalled();
    });
  });
});
