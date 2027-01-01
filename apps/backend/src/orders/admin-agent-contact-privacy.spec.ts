jest.mock('../common/utils/money-alert.util', () => ({
  reportMoneyAnomaly: jest.fn(),
}));
import { AdminOrdersController } from './admin-orders.controller';

describe('platform support agent contact', () => {
  let controller: any;
  let denied: boolean;

  beforeEach(() => {
    denied = false;
    controller = Object.create(AdminOrdersController.prototype);
    controller.geo = {
      require: jest.fn(async () => {
        if (denied) throw new Error('Forbidden');
        return { all: true };
      }),
      assertOrder: jest.fn(async () => undefined),
    };
    controller.ordersService = {
      getOrderById: jest.fn(async () => ({
        id: 'order-1',
        current_status: 'complete',
        assigned_agent: { id: 'agent-1', user_id: 'user-1', user: null },
        client: { user: { email: 'client@example.com' } },
      })),
      getAgentContactForPlatformSupport: jest.fn(async () => ({
        user_id: 'user-1',
        user: {
          id: 'user-1',
          email: 'agent@example.com',
          phone_number: '+237600000000',
        },
      })),
    };
    controller.notificationsService = {
      sendMerchantEngagementHtmlEmail: jest.fn(async () => undefined),
      sendInternalSms: jest.fn(async () => undefined),
    };
    controller.recordIntervention = jest.fn(async () => undefined);
  });

  it('lets authorized support email and text the agent after completion', async () => {
    await controller.sendEmail('order-1', {
      recipient_type: 'agent',
      subject: 'Support',
      message: 'Hello',
    });
    await controller.sendSms('order-1', {
      recipient_type: 'agent',
      message: 'Hello',
    });
    expect(
      controller.notificationsService.sendMerchantEngagementHtmlEmail
    ).toHaveBeenCalled();
    expect(
      JSON.stringify(
        controller.notificationsService.sendMerchantEngagementHtmlEmail.mock
          .calls
      )
    ).toContain('agent@example.com');
    expect(
      controller.notificationsService.sendInternalSms
    ).toHaveBeenCalledWith(
      '+237600000000',
      'Hello'
    );
  });

  it('does not load private contact details without platform permission', async () => {
    denied = true;
    await expect(
      controller.sendSms('order-1', {
        recipient_type: 'agent',
        message: 'Hello',
      })
    ).rejects.toThrow('Forbidden');
    expect(
      controller.ordersService.getAgentContactForPlatformSupport
    ).not.toHaveBeenCalled();
  });

  it('does not load agent contact details for other admin actions', async () => {
    const order = await controller.requireOrder('order-1');
    expect(order.assigned_agent.user).toBeNull();
    expect(
      controller.ordersService.getAgentContactForPlatformSupport
    ).not.toHaveBeenCalled();
  });
});
