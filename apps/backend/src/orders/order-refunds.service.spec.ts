import { HttpException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { OrderRefundsService } from './order-refunds.service';
import { OrderQueueService } from './order-queue.service';
import { RefundConfigService } from './refund-config.service';
import { RefundDestinationRouter } from './refund-destination.router';
import { RefundEventService } from './refund-event.service';
import { RefundPaymentService } from './refund-payment.service';
import { ReturnWorkflowService } from './return-workflow.service';

jest.mock('../accounts/accounts.service', () => ({
  AccountsService: class AccountsService {},
}));
jest.mock('../hasura/hasura-system.service', () => ({
  HasuraSystemService: class HasuraSystemService {},
}));
jest.mock('../hasura/hasura-user.service', () => ({
  HasuraUserService: class HasuraUserService {},
}));

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { AccountsService } = require('../accounts/accounts.service');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { HasuraSystemService } = require('../hasura/hasura-system.service');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { HasuraUserService } = require('../hasura/hasura-user.service');

describe('OrderRefundsService', () => {
  let service: OrderRefundsService;
  let hasuraSystem: jest.Mocked<Pick<HasuraSystemService, 'executeQuery' | 'executeMutation' | 'getAccount'>>;
  let hasuraUser: jest.Mocked<Pick<HasuraUserService, 'getUser' | 'sessionPersonaContext'>>;
  let accounts: { registerTransaction: jest.Mock };

  const businessUser = {
    id: 'biz-user',
    user_type_id: 'business',
    active_persona: 'business',
    business: { id: 'b1', user_id: 'biz-user' },
    client: null,
    agent: null,
  };

  const clientUser = {
    id: 'cli-user',
    user_type_id: 'client',
    active_persona: 'client',
    client: { id: 'c1', user_id: 'cli-user' },
    business: null,
    agent: null,
  };

  const orderCtx = {
    id: 'o1',
    order_number: 'ORD-1',
    current_status: 'refund_requested',
    subtotal: 100,
    base_delivery_fee: 0,
    per_km_delivery_fee: 0,
    currency: 'USD',
    completed_at: new Date().toISOString(),
    client_id: 'c1',
    business_id: 'b1',
    business_location_id: null,
    payment_source: 'wallet',
    payment_status: 'paid',
    client: { user_id: 'u1' },
    business: { user_id: 'biz-user' },
  };

  beforeEach(async () => {
    const mockHasuraSystem = {
      executeQuery: jest.fn(),
      executeMutation: jest.fn(),
      getAccount: jest.fn(),
    };
    const mockHasuraUser = {
      getUser: jest.fn(),
      sessionPersonaContext: jest.fn().mockReturnValue({
        jwtDefaultRole: 'business',
        jwtAllowedRoles: ['business'],
      }),
    };
    const mockAccounts = {
      registerTransaction: jest.fn().mockResolvedValue({ success: true }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrderRefundsService,
        { provide: HasuraSystemService, useValue: mockHasuraSystem },
        { provide: HasuraUserService, useValue: mockHasuraUser },
        { provide: AccountsService, useValue: mockAccounts },
        { provide: OrderQueueService, useValue: { sendOrderStatusUpdatedMessage: jest.fn() } },
        { provide: RefundConfigService, useValue: { isV2Enabled: () => false } },
        { provide: RefundDestinationRouter, useValue: { resolve: () => 'wallet' } },
        {
          provide: RefundPaymentService,
          useValue: { processPayment: jest.fn().mockResolvedValue({ success: true, async: false }) },
        },
        { provide: RefundEventService, useValue: { appendEvent: jest.fn(), listEvents: jest.fn() } },
        { provide: ReturnWorkflowService, useValue: {} },
      ],
    }).compile();

    service = module.get(OrderRefundsService);
    hasuraSystem = module.get(HasuraSystemService);
    hasuraUser = module.get(HasuraUserService);
    accounts = module.get(AccountsService);
  });

  it('approvePartialRefund rejects amount >= subtotal', async () => {
    hasuraUser.getUser.mockResolvedValue(businessUser as never);
    hasuraSystem.executeQuery.mockImplementation((query: string) => {
      if (query.includes('orders_by_pk')) {
        return Promise.resolve({ orders_by_pk: orderCtx });
      }
      if (query.includes('order_refund_requests')) {
        return Promise.resolve({ order_refund_requests: [{ id: 'req-1' }] });
      }
      return Promise.resolve({});
    });

    await expect(
      service.approvePartialRefund('o1', {
        amount: 100,
        inspectionAcknowledged: true,
      })
    ).rejects.toThrow(HttpException);
  });

  it('approvePartialRefund rejects amount <= 0', async () => {
    hasuraUser.getUser.mockResolvedValue(businessUser as never);
    hasuraSystem.executeQuery.mockImplementation((query: string) => {
      if (query.includes('orders_by_pk')) {
        return Promise.resolve({ orders_by_pk: orderCtx });
      }
      if (query.includes('order_refund_requests')) {
        return Promise.resolve({ order_refund_requests: [{ id: 'req-1' }] });
      }
      return Promise.resolve({});
    });

    await expect(
      service.approvePartialRefund('o1', {
        amount: 0,
        inspectionAcknowledged: true,
      })
    ).rejects.toThrow(HttpException);
  });

  it('rejectRefundRequest requires business persona', async () => {
    hasuraUser.getUser.mockResolvedValue(clientUser as never);
    hasuraUser.sessionPersonaContext.mockReturnValue({
      jwtDefaultRole: 'client',
      jwtAllowedRoles: ['client'],
    });

    await expect(
      service.rejectRefundRequest('o1', { rejectionReason: 'x' })
    ).rejects.toThrow(HttpException);
  });

  it('approveFullRefund does not pay a delivery fee the customer never paid', async () => {
    hasuraUser.getUser.mockResolvedValue(businessUser as never);
    hasuraSystem.getAccount.mockResolvedValue({ id: 'acct-client' } as never);
    hasuraSystem.executeQuery.mockImplementation((query: string) => {
      if (query.includes('orders_by_pk')) {
        return Promise.resolve({
          orders_by_pk: {
            ...orderCtx,
            subtotal: 70000,
            base_delivery_fee: 500,
            per_km_delivery_fee: 300,
            delivery_fee_waived: true,
            client: { user_id: 'cli-user' },
          },
        });
      }
      if (query.includes('order_refund_requests')) {
        return Promise.resolve({ order_refund_requests: [{ id: 'req-1' }] });
      }
      return Promise.resolve({});
    });

    await service.approveFullRefund('o1', {
      inspectionAcknowledged: true,
      refundDeliveryFee: true,
    });

    expect(accounts.registerTransaction).toHaveBeenCalledTimes(1);
    expect(accounts.registerTransaction).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 70000, transactionType: 'refund' })
    );
  });

  it('approveFullRefund still refunds a delivery fee the customer paid', async () => {
    hasuraUser.getUser.mockResolvedValue(businessUser as never);
    hasuraSystem.getAccount.mockResolvedValue({ id: 'acct-client' } as never);
    hasuraSystem.executeQuery.mockImplementation((query: string) => {
      if (query.includes('orders_by_pk')) {
        return Promise.resolve({
          orders_by_pk: {
            ...orderCtx,
            subtotal: 100,
            base_delivery_fee: 10,
            per_km_delivery_fee: 5,
            delivery_fee_waived: false,
            client: { user_id: 'cli-user' },
          },
        });
      }
      if (query.includes('order_refund_requests')) {
        return Promise.resolve({ order_refund_requests: [{ id: 'req-1' }] });
      }
      return Promise.resolve({});
    });

    await service.approveFullRefund('o1', {
      inspectionAcknowledged: true,
      refundDeliveryFee: true,
    });

    expect(accounts.registerTransaction).toHaveBeenCalledTimes(2);
    expect(accounts.registerTransaction).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 15, transactionType: 'refund' })
    );
  });

  it('approveReplaceItem requires inspection acknowledgment', async () => {
    hasuraUser.getUser.mockResolvedValue(businessUser as never);

    await expect(
      service.approveReplaceItem('o1', { inspectionAcknowledged: false })
    ).rejects.toThrow(HttpException);
  });

  describe('adminForceRefund on a failed order', () => {
    const failedCtx = { ...orderCtx, current_status: 'failed' };
    const mockQueries = (resolved: boolean) =>
      hasuraSystem.executeQuery.mockImplementation((query: string) => {
        if (query.includes('ForceRefundFailedDeliveryGuard')) {
          return Promise.resolve({
            failed_deliveries: resolved ? [{ id: 'fd-1', status: 'completed' }] : [],
          });
        }
        if (query.includes('orders_by_pk')) return Promise.resolve({ orders_by_pk: failedCtx });
        return Promise.resolve({});
      });

    it('refuses when the failed delivery was resolved (it already refunded the client)', async () => {
      mockQueries(true);
      await expect(service.adminForceRefund({ orderId: 'o1' } as never)).rejects.toMatchObject({
        status: 409,
      });
      expect(hasuraSystem.executeMutation).not.toHaveBeenCalled();
    });

    it('still allows a force refund when no resolution was chosen', async () => {
      mockQueries(false);
      hasuraUser.getUser.mockResolvedValue(businessUser as never);
      hasuraSystem.executeMutation.mockResolvedValue({
        insert_order_refund_requests_one: { id: 'req-1' },
      } as never);
      await service.adminForceRefund({ orderId: 'o1' } as never).catch(() => undefined);
      expect(
        hasuraSystem.executeQuery.mock.calls.some(([q]) =>
          String(q).includes('ForceRefundFailedDeliveryGuard')
        )
      ).toBe(true);
      expect(hasuraUser.getUser).toHaveBeenCalled();
    });
  });
});
