import { HttpException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSIONS_KEY } from '../rbac/permissions.decorator';
import { PlatformPermissions } from '../rbac/platform-permissions';
import { AdminFailedDeliveriesController } from './admin-failed-deliveries.controller';

describe('AdminFailedDeliveriesController', () => {
  const failedDeliveries = {
    listSellerFollowups: jest.fn(async () => []),
    closeSellerFollowup: jest.fn(async () => ({ success: true })),
  };
  const returns = {
    handover: jest.fn(async () => ({ state: 'at_hub' })),
    accept: jest.fn(async () => ({ state: 'accepted' })),
    close: jest.fn(async () => ({ state: 'closed' })),
  };
  const controller = new AdminFailedDeliveriesController(
    failedDeliveries as never,
    returns as never
  );
  const req = { user: { id: 'ops-1' } };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('requires the financial refunds permission on the controller', () => {
    expect(
      new Reflector().get(PERMISSIONS_KEY, AdminFailedDeliveriesController)
    ).toEqual([PlatformPermissions.FINANCIAL_REFUNDS]);
  });

  it('lists closed follow-ups only for the exact state, and open otherwise', () => {
    controller.list('closed');
    controller.list('Closed');
    controller.list('closed ');
    controller.list(undefined);
    expect(failedDeliveries.listSellerFollowups.mock.calls.map((c) => c[0])).toEqual([
      'closed',
      'open',
      'open',
      'open',
    ]);
  });

  it('refuses to close a follow-up without a note', () => {
    for (const body of [undefined, {}, { note: '   ' }, { note: '' }]) {
      let error: unknown;
      try {
        controller.close('o1', body as { note?: string });
      } catch (caught) {
        error = caught;
      }
      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(400);
      expect((error as HttpException).message).toBe('note is required');
    }
    expect(failedDeliveries.closeSellerFollowup).not.toHaveBeenCalled();
  });

  it('trims the note and records ops as the actor on return actions', async () => {
    await controller.close('o1', { note: '  settled by wire  ' });
    expect(failedDeliveries.closeSellerFollowup).toHaveBeenCalledWith(
      'o1',
      'settled by wire'
    );

    await controller.handover(
      'o1',
      { destination: 'hub', reference: 'Akwa' },
      req
    );
    expect(returns.handover).toHaveBeenCalledWith(
      'o1',
      { kind: 'admin', userId: 'ops-1' },
      { destination: 'hub', reference: 'Akwa' }
    );

    await controller.accept('o1', req);
    expect(returns.accept).toHaveBeenCalledWith('o1', {
      kind: 'admin',
      userId: 'ops-1',
    });
  });
});
