import { HttpException, HttpStatus } from '@nestjs/common';
import { DashboardService } from './dashboard.service';

describe('DashboardService', () => {
  let service: DashboardService;
  let hasuraUserService: { getUser: jest.Mock };
  let hasuraSystemService: { executeQuery: jest.Mock };
  let paymentRouting: { resolveRailForUser: jest.Mock };
  let stripeConnectService: { isPayoutReady: jest.Mock };
  let ordersService: { getOpenOrders: jest.Mock };

  beforeEach(() => {
    hasuraUserService = { getUser: jest.fn() };
    hasuraSystemService = {
      executeQuery: jest.fn().mockResolvedValue({
        items_aggregate: { aggregate: { count: 0 } },
        rental_location_listings_aggregate: { aggregate: { count: 0 } },
        orders_aggregate: { aggregate: { count: 0 } },
        failed_deliveries_aggregate: { aggregate: { count: 0 } },
        agents: [],
        user_uploads: [],
      }),
    };
    paymentRouting = {
      resolveRailForUser: jest.fn().mockResolvedValue('mobile_money'),
    };
    stripeConnectService = {
      isPayoutReady: jest.fn().mockResolvedValue(false),
    };
    ordersService = {
      getOpenOrders: jest.fn().mockResolvedValue({ success: true, orders: [] }),
    };
    service = new DashboardService(
      hasuraUserService as any,
      hasuraSystemService as any,
      {} as any,
      { hasPermission: jest.fn().mockResolvedValue(false) } as any,
      {
        listPendingForBusiness: jest
          .fn()
          .mockResolvedValue({ incoming: [], outgoing: [] }),
      } as any,
      { pendingSummary: jest.fn().mockResolvedValue({ count: 0, firstJob: null }) } as any,
      paymentRouting as any,
      stripeConnectService as any,
      ordersService as any
    );
  });

  describe('getActionsNeeded', () => {
    it('returns empty actions when persona has no profile', async () => {
      hasuraUserService.getUser.mockResolvedValue({
        id: 'u1',
        user_type_id: 'client', active_persona: 'client',
      });

      await expect(service.getActionsNeeded()).resolves.toEqual({
        actions: [],
        totalCount: 0,
      });
      expect(hasuraSystemService.executeQuery).not.toHaveBeenCalled();
    });

    it('counts business pending orders with order_status variable type', async () => {
      hasuraUserService.getUser.mockResolvedValue({
        id: 'u1',
        user_type_id: 'business', active_persona: 'business',
        business: { id: 'biz-1' },
      });
      hasuraSystemService.executeQuery.mockImplementation(
        async (query: string) => {
          if (query.includes('OrdersByStatus')) {
            return { orders_aggregate: { aggregate: { count: 2 } } };
          }
          if (query.includes('pending_cash') || query.includes('Cash')) {
            return { orders_aggregate: { aggregate: { count: 0 } } };
          }
          if (query.includes('failed_deliver')) {
            return { orders_aggregate: { aggregate: { count: 0 } } };
          }
          return {
            items_aggregate: { aggregate: { count: 0 } },
            rental_location_listings_aggregate: { aggregate: { count: 0 } },
            orders_aggregate: { aggregate: { count: 0 } },
            failed_deliveries_aggregate: { aggregate: { count: 0 } },
          };
        }
      );

      const result = await service.getActionsNeeded();

      const orderQueryCall = hasuraSystemService.executeQuery.mock.calls.find(
        ([query]) => String(query).includes('OrdersByStatus')
      );
      expect(orderQueryCall).toBeDefined();
      expect(String(orderQueryCall?.[0])).toContain('$status: order_status!');
      expect(String(orderQueryCall?.[0])).not.toContain('$status: String!');
      expect(orderQueryCall?.[1]).toEqual({
        businessId: 'biz-1',
        status: 'pending',
      });
      expect(result.actions).toEqual([
        expect.objectContaining({
          id: 'orders_pending',
          kind: 'orders_pending',
          priority: 'high',
          count: 2,
        }),
      ]);
      expect(result.totalCount).toBe(2);
    });

    it('counts client pending and active deliveries with order_status lists', async () => {
      hasuraUserService.getUser.mockResolvedValue({
        id: 'u1',
        user_type_id: 'client', active_persona: 'client',
        client: { id: 'client-1' },
      });
      hasuraSystemService.executeQuery.mockImplementation(
        async (query: string, vars?: { statuses?: string[] }) => {
          if (query.includes('ClientPendingOrders')) {
            const statuses = vars?.statuses ?? [];
            if (statuses.includes('pending_payment')) {
              return { orders_aggregate: { aggregate: { count: 2 } } };
            }
            if (statuses.includes('pending')) {
              return { orders_aggregate: { aggregate: { count: 1 } } };
            }
            return { orders_aggregate: { aggregate: { count: 0 } } };
          }
          if (query.includes('ClientActiveDeliveries')) {
            return { orders_aggregate: { aggregate: { count: 1 } } };
          }
          return { orders_aggregate: { aggregate: { count: 0 } } };
        }
      );

      const result = await service.getActionsNeeded();

      const pendingCalls = hasuraSystemService.executeQuery.mock.calls.filter(
        ([query]) => String(query).includes('ClientPendingOrders')
      );
      const activeCall = hasuraSystemService.executeQuery.mock.calls.find(
        ([query]) => String(query).includes('ClientActiveDeliveries')
      );

      expect(String(pendingCalls[0]?.[0])).toContain('$statuses: [order_status!]!');
      expect(String(pendingCalls[0]?.[0])).not.toContain('$statuses: [String!]!');
      expect(pendingCalls.map(([, vars]) => vars)).toEqual(
        expect.arrayContaining([
          { clientId: 'client-1', statuses: ['pending_payment'] },
          { clientId: 'client-1', statuses: ['pending'] },
        ])
      );

      expect(String(activeCall?.[0])).toContain('$statuses: [order_status!]!');
      expect(activeCall?.[1]).toEqual({
        clientId: 'client-1',
        statuses: ['picked_up', 'in_transit', 'out_for_delivery'],
      });

      expect(result.totalCount).toBe(4);
      expect(result.actions.map((a) => a.id)).toEqual([
        'orders_pending_payment',
        'orders_awaiting_confirmation',
        'active_delivery',
      ]);
      expect(result.actions).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: 'orders_pending_payment',
            count: 2,
            priority: 'high',
          }),
          expect.objectContaining({
            id: 'orders_awaiting_confirmation',
            count: 1,
            priority: 'normal',
          }),
        ])
      );
    });

    it('keeps a merchant-pending order out of the payment action', async () => {
      hasuraUserService.getUser.mockResolvedValue({
        id: 'u1',
        user_type_id: 'client',
        active_persona: 'client',
        client: { id: 'client-1' },
      });
      hasuraSystemService.executeQuery.mockImplementation(
        async (query: string, vars?: { statuses?: string[] }) => {
          if (query.includes('ClientPendingOrders')) {
            const statuses = vars?.statuses ?? [];
            if (statuses.includes('pending_payment')) {
              return { orders_aggregate: { aggregate: { count: 0 } } };
            }
            if (statuses.includes('pending') && statuses.length === 1) {
              return { orders_aggregate: { aggregate: { count: 3 } } };
            }
          }
          return { orders_aggregate: { aggregate: { count: 0 } } };
        }
      );

      const result = await service.getActionsNeeded();

      expect(result.actions.map((a) => a.id)).toEqual(['orders_awaiting_confirmation']);
      expect(result.actions[0]).toMatchObject({ count: 3, priority: 'normal' });
      expect(result.totalCount).toBe(3);
    });

    it('omits zero-count actions and sorts critical before high', async () => {
      hasuraUserService.getUser.mockResolvedValue({
        id: 'u1',
        user_type_id: 'business', active_persona: 'business',
        business: { id: 'biz-1' },
      });
      hasuraSystemService.executeQuery.mockImplementation(
        async (query: string, vars: { status?: string }) => {
          if (
            query.includes('ItemsByModeration') &&
            vars.status === 'rejected'
          ) {
            return { items_aggregate: { aggregate: { count: 1 } } };
          }
          if (
            query.includes('OrdersByStatus') &&
            vars.status === 'pending'
          ) {
            return { orders_aggregate: { aggregate: { count: 4 } } };
          }
          return {
            items_aggregate: { aggregate: { count: 0 } },
            rental_location_listings_aggregate: { aggregate: { count: 0 } },
            orders_aggregate: { aggregate: { count: 0 } },
            failed_deliveries_aggregate: { aggregate: { count: 0 } },
          };
        }
      );

      const result = await service.getActionsNeeded();

      expect(result.actions.map((a) => a.id)).toEqual([
        'item_rejected',
        'orders_pending',
      ]);
      expect(result.totalCount).toBe(5);
    });

    it('loads agent ID docs via document_type names and is_approved', async () => {
      hasuraUserService.getUser.mockResolvedValue({
        id: 'u1',
        user_type_id: 'agent',
        active_persona: 'agent',
        agent: { id: 'agent-1' },
      });
      hasuraSystemService.executeQuery.mockImplementation(
        async (query: string) => {
          if (query.includes('AgentIdDoc')) {
            return {
              user_uploads: [{ id: 'up1', is_approved: false, note: 'bad scan' }],
            };
          }
          return {
            agents: [
              { agent_addresses: [{ address: { country: 'CM' } }] },
            ],
            orders_aggregate: { aggregate: { count: 0 } },
            user_uploads: [],
          };
        }
      );

      const result = await service.getActionsNeeded();

      const idCall = hasuraSystemService.executeQuery.mock.calls.find(
        ([query]) => String(query).includes('AgentIdDoc')
      );
      expect(String(idCall?.[0])).toContain('document_type: { name: { _in: $names } }');
      expect(String(idCall?.[0])).toContain('is_approved');
      expect(String(idCall?.[0])).not.toContain('upload_type');
      expect(idCall?.[1]).toEqual({
        userId: 'u1',
        names: ['id_card', 'passport', 'driver_license'],
      });

      expect(ordersService.getOpenOrders).toHaveBeenCalled();

      expect(result.actions).toEqual([
        expect.objectContaining({
          id: 'id_verification',
          kind: 'id_verification',
          priority: 'critical',
          count: 1,
        }),
      ]);
    });

    it('keeps active orders when the available-orders list fails', async () => {
      paymentRouting.resolveRailForUser.mockResolvedValue('stripe');
      stripeConnectService.isPayoutReady.mockResolvedValue(true);
      ordersService.getOpenOrders.mockRejectedValue(new Error('orders down'));
      hasuraUserService.getUser.mockResolvedValue({
        id: 'u1',
        user_type_id: 'agent',
        active_persona: 'agent',
        agent: { id: 'agent-1' },
      });
      hasuraSystemService.executeQuery.mockImplementation(
        async (query: string) => {
          if (query.includes('AgentActiveOrders')) {
            return {
              agents: [{ orders_aggregate: { aggregate: { count: 3 } } }],
            };
          }
          return { agents: [], user_uploads: [] };
        }
      );

      const result = await service.getActionsNeeded();

      expect(result.actions).toEqual([
        expect.objectContaining({
          id: 'active_orders',
          kind: 'active_orders',
          count: 3,
        }),
      ]);
    });

    it('counts a missing open-orders payload as zero', async () => {
      paymentRouting.resolveRailForUser.mockResolvedValue('stripe');
      stripeConnectService.isPayoutReady.mockResolvedValue(true);
      ordersService.getOpenOrders.mockResolvedValue({ success: true });
      hasuraUserService.getUser.mockResolvedValue({
        id: 'u1',
        user_type_id: 'agent',
        active_persona: 'agent',
        agent: { id: 'agent-1' },
      });

      await expect(service.getActionsNeeded()).resolves.toEqual({
        actions: [],
        totalCount: 0,
      });
    });

    it('counts open deliveries from the available-orders list', async () => {
      paymentRouting.resolveRailForUser.mockResolvedValue('stripe');
      stripeConnectService.isPayoutReady.mockResolvedValue(true);
      ordersService.getOpenOrders.mockResolvedValue({
        success: true,
        orders: [{ id: 'o1' }, { id: 'o2' }],
      });
      hasuraUserService.getUser.mockResolvedValue({
        id: 'u1',
        user_type_id: 'agent',
        active_persona: 'agent',
        agent: { id: 'agent-1' },
      });

      const result = await service.getActionsNeeded();

      expect(ordersService.getOpenOrders).toHaveBeenCalled();
      expect(result.actions).toEqual([
        expect.objectContaining({
          id: 'open_deliveries',
          kind: 'open_deliveries',
          count: 2,
        }),
      ]);
    });

    it('emits setup_payouts for Stripe agents who are not payout-ready', async () => {
      paymentRouting.resolveRailForUser.mockResolvedValue('stripe');
      stripeConnectService.isPayoutReady.mockResolvedValue(false);
      hasuraUserService.getUser.mockResolvedValue({
        id: 'u1',
        user_type_id: 'agent',
        active_persona: 'agent',
        agent: { id: 'agent-1' },
      });

      const result = await service.getActionsNeeded();

      const idCall = hasuraSystemService.executeQuery.mock.calls.find(
        ([query]) => String(query).includes('AgentIdDoc')
      );
      expect(idCall).toBeUndefined();
      expect(result.actions).toEqual([
        expect.objectContaining({
          id: 'setup_payouts',
          kind: 'setup_payouts',
          priority: 'critical',
          count: 1,
        }),
      ]);
    });

    it('omits ID and payouts actions when Stripe payouts are ready', async () => {
      paymentRouting.resolveRailForUser.mockResolvedValue('stripe');
      stripeConnectService.isPayoutReady.mockResolvedValue(true);
      hasuraUserService.getUser.mockResolvedValue({
        id: 'u1',
        user_type_id: 'agent',
        active_persona: 'agent',
        agent: { id: 'agent-1' },
      });

      const result = await service.getActionsNeeded();

      expect(result.actions.map((a) => a.kind)).not.toContain('id_verification');
      expect(result.actions.map((a) => a.kind)).not.toContain('setup_payouts');
    });

    function businessWithTwoOrders() {
      hasuraUserService.getUser.mockResolvedValue({
        id: 'u1',
        user_type_id: 'business',
        active_persona: 'business',
        business: { id: 'biz-1' },
      });
      hasuraSystemService.executeQuery.mockImplementation(async (query: string) => {
        if (query.includes('OrdersByStatus')) {
          return { orders_aggregate: { aggregate: { count: 2 } } };
        }
        return {
          items_aggregate: { aggregate: { count: 0 } },
          rental_location_listings_aggregate: { aggregate: { count: 0 } },
          orders_aggregate: { aggregate: { count: 0 } },
          failed_deliveries_aggregate: { aggregate: { count: 0 } },
        };
      });
    }

    it('shows photo review with the variant name and hides a zero count', async () => {
      businessWithTwoOrders();
      const summary = (service as any).aiImageCleanupService.pendingSummary as jest.Mock;
      summary.mockResolvedValue({
        count: 3,
        firstJob: {
          id: 'job-9',
          item: { name: 'Shirt' },
          item_variant: { name: 'Shirt / Blue' },
        },
      });
      const shown = await service.getActionsNeeded();
      expect(shown.actions).toEqual([
        expect.objectContaining({ id: 'orders_pending', count: 2 }),
        expect.objectContaining({
          id: 'ai_image_cleanup_ready',
          kind: 'ai_image_cleanup_ready',
          count: 3,
          primaryId: 'job-9',
          primaryLabel: 'Shirt / Blue',
        }),
      ]);
      expect(shown.totalCount).toBe(5);

      summary.mockResolvedValue({
        count: 0,
        firstJob: { id: 'job-9', item: { name: 'Shirt' }, item_variant: null },
      });
      const hidden = await service.getActionsNeeded();
      expect(hidden.actions.map((a) => a.kind)).not.toContain('ai_image_cleanup_ready');
      expect(hidden.totalCount).toBe(2);

      summary.mockResolvedValue({
        count: 1,
        firstJob: { id: 'job-2', item: { name: 'Shirt' }, item_variant: null },
      });
      const itemName = await service.getActionsNeeded();
      expect(itemName.actions).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: 'ai_image_cleanup_ready',
            primaryId: 'job-2',
            primaryLabel: 'Shirt',
          }),
        ])
      );
    });

    it('keeps the other actions when the photo-review count fails', async () => {
      businessWithTwoOrders();
      const summary = (service as any).aiImageCleanupService.pendingSummary as jest.Mock;
      summary.mockRejectedValue(new Error('hasura down'));
      const result = await service.getActionsNeeded();
      expect(result.actions).toEqual([
        expect.objectContaining({ id: 'orders_pending', count: 2 }),
      ]);
      expect(result.totalCount).toBe(2);
    });
  });

  describe('getAggregates', () => {
    it('rejects non-business users', async () => {
      hasuraUserService.getUser.mockResolvedValue({
        id: 'u1',
        user_type_id: 'client', active_persona: 'client',
        client: { id: 'c1' },
      });

      try {
        await service.getAggregates();
        fail('expected Forbidden');
      } catch (error: any) {
        expect(error).toBeInstanceOf(HttpException);
        expect(error.getStatus()).toBe(HttpStatus.FORBIDDEN);
      }
    });

    it('returns product view stats and top viewed products', async () => {
      service = new DashboardService(
        hasuraUserService as any,
        hasuraSystemService as any,
        {
          isBusinessAdmin: jest.fn().mockResolvedValue(false),
        } as any,
        { hasAnyPermission: jest.fn().mockResolvedValue(false) } as any,
        {
          listPendingForBusiness: jest
            .fn()
            .mockResolvedValue({ incoming: [], outgoing: [] }),
        } as any,
        {
          pendingSummary: jest.fn().mockResolvedValue({ count: 0, firstJob: null }),
        } as any,
        paymentRouting as any,
        stripeConnectService as any,
        ordersService as any
      );
      hasuraUserService.getUser.mockResolvedValue({
        id: 'u1',
        user_type_id: 'business',
        active_persona: 'business',
        business: { id: 'biz-1' },
      });
      hasuraSystemService.executeQuery.mockImplementation(
        async (query: string) => {
          if (query.includes('DashboardItemLikes')) {
            return { items_aggregate: { aggregate: { sum: { likes_count: 27 } } } };
          }
          if (query.includes('DashboardProductViewStats')) {
            return {
              total: { aggregate: { count: 12 } },
              last7d: { aggregate: { count: 3 } },
            };
          }
          if (query.includes('DashboardTopViewedCandidates')) {
            return {
              business_inventory: [
                { id: 'inv-1a', item_id: 'item-1', item: { id: 'item-1' } },
              ],
            };
          }
          if (query.includes('DashboardTopViewedProducts')) {
            return {
              business_inventory: [
                {
                  id: 'inv-1a',
                  item_id: 'item-1',
                  computed_available_quantity: 0,
                  item: {
                    id: 'item-1',
                    name: 'Coffee',
                    item_images: [{ image_url: 'https://img/coffee.jpg' }],
                  },
                  item_view_events_aggregate: { aggregate: { count: 5 } },
                },
                {
                  id: 'inv-1b',
                  item_id: 'item-1',
                  computed_available_quantity: 0,
                  item: {
                    id: 'item-1',
                    name: 'Coffee',
                    item_images: [{ image_url: 'https://img/coffee.jpg' }],
                  },
                  item_view_events_aggregate: { aggregate: { count: 3 } },
                },
                {
                  id: 'inv-2',
                  item_id: 'item-2',
                  computed_available_quantity: 3,
                  item: { id: 'item-2', name: 'Tea', item_images: [] },
                  item_view_events_aggregate: { aggregate: { count: 0 } },
                },
              ],
            };
          }
          if (query.includes('DashboardUniqueClientCount')) {
            return { clients_aggregate: { aggregate: { count: 2 } } };
          }
          if (query.includes('DashboardCatalogReadiness')) {
            return {
              approved: { aggregate: { count: 3 } },
              pending: { aggregate: { count: 1 } },
              rejected: { aggregate: { count: 0 } },
              approved_rentals: { aggregate: { count: 0 } },
              pending_rentals: { aggregate: { count: 0 } },
              rejected_rentals: { aggregate: { count: 0 } },
              latest_item: [{ created_at: '2026-08-01T00:00:00.000Z' }],
              latest_rental: [],
            };
          }
          if (query.includes('DashboardLocationProfile')) {
            return {
              business_locations: [
                { logo_url: 'https://img/logo.png', operating_hours: {} },
              ],
            };
          }
          if (query.includes('DashboardItemsNeedingAiCleanup')) {
            return { items_aggregate: { aggregate: { count: 2 } } };
          }
          if (query.includes('BusinessTipsReminders')) {
            return { businesses_by_pk: { tips_reminders_enabled: true } };
          }
          if (query.includes('all_reels:')) {
            return {
              all_reels: { aggregate: { count: 2 } },
              approved_reels: {
                aggregate: {
                  count: 1,
                  sum: { view_count: 42, like_count: 7 },
                },
              },
            };
          }
          if (query.includes('DashboardToday')) {
            return {
              orders_today: {
                aggregate: { count: 2, sum: { subtotal: 7500 } },
              },
              handovers_today: { aggregate: { count: 1 } },
              returns_today: { aggregate: { count: 0 } },
            };
          }
          if (query.includes('DashboardOrdersByStatus')) {
            return {
              pending: { aggregate: { count: 1 } },
              confirmed: { aggregate: { count: 2 } },
              total: { aggregate: { count: 3 } },
            };
          }
          return {
            orders_aggregate: { nodes: [], aggregate: { count: 0 } },
            items_aggregate: { aggregate: { count: 0 } },
            rental_items_aggregate: { aggregate: { count: 0 } },
            business_locations_aggregate: { aggregate: { count: 0 } },
            business_inventory_aggregate: { aggregate: { count: 0 } },
            failed_deliveries_aggregate: { aggregate: { count: 0 } },
            clients_aggregate: { aggregate: { count: 0 } },
          };
        }
      );

      const result = await service.getAggregates();

      expect(result.totalProductViews).toBe(12);
      expect(result.productViewsLast7d).toBe(3);
      expect(result.totalItemLikes).toBe(27);
      expect(result.topViewedProducts).toEqual([
        {
          inventoryItemId: 'inv-1a',
          itemId: 'item-1',
          itemName: 'Coffee',
          imageUrl: 'https://img/coffee.jpg',
          viewsCount: 8,
        },
      ]);
      expect(result.uniqueClientCount).toBe(2);
      expect(result.approvedItemCount).toBe(3);
      expect(result.hasLogo).toBe(true);
      expect(result.itemsNeedingAiCleanupCount).toBe(2);
      expect(result.tipsRemindersEnabled).toBe(true);
      expect(result.reelCount).toBe(2);
      expect(result.approvedReelCount).toBe(1);
      expect(result.reelViewCount).toBe(42);
      expect(result.reelLikeCount).toBe(7);
      expect(result.topViewedOutOfStockCount).toBe(1);
      const withPackStock = (service as any).mergeTopViewedByItem([
        {
          id: 'inv-pack',
          item_id: 'item-3',
          computed_available_quantity: 0,
          item: { id: 'item-3', name: 'Juice', item_images: [] },
          item_view_events_aggregate: { aggregate: { count: 4 } },
          sibling_inventory_aggregate: {
            aggregate: { sum: { quantity: 10, reserved_quantity: 2 } },
          },
        },
      ]);
      expect(withPackStock[0].availableQty).toBe(8);
      expect(result.ordersByStatus).toEqual({ pending: 1, confirmed: 2 });
      expect(result.ordersTotal).toBe(3);
      expect(result.salesToday).toBe(7500);
      expect(result.salesLast7d).toBe(0);
      expect(result.ordersLast7d).toBe(0);
      expect(result.productViewsToday).toBe(0);
      expect(result.productViews7d).toBe(0);
      expect(result.itemLikesToday).toBe(0);
      expect(result.itemLikesLast7d).toBe(0);
      expect(result.ordersToday).toBe(2);
      expect(result.rentalHandoversToday).toBe(1);
      expect(result.rentalReturnsToday).toBe(0);
      expect(result.pendingRentalCount).toBe(0);
      expect(
        hasuraSystemService.executeQuery.mock.calls.some((c) =>
          String(c[0]).includes('DashboardTopViewedCandidates')
        )
      ).toBe(true);
      expect(
        hasuraSystemService.executeQuery.mock.calls.some((c) =>
          String(c[0]).includes('DashboardTopViewedStock')
        )
      ).toBe(false);
    });
  });

  describe('getTodayStats', () => {
    it('sums today orders (rentals excluded) and counts hand-overs and returns in the owner zone', async () => {
      hasuraSystemService.executeQuery.mockResolvedValue({
        orders_today: { aggregate: { count: 3, sum: { subtotal: '15000.00' } } },
        handovers_today: { aggregate: { count: 2 } },
        returns_today: { aggregate: { count: 1 } },
      });
      const now = new Date('2026-12-04T23:30:00.000Z');
      const result = await (service as any).getTodayStats(
        'biz-1',
        'Africa/Douala',
        now
      );
      expect(result).toEqual({
        salesToday: 15000,
        ordersToday: 3,
        salesLast7d: 0,
        ordersLast7d: 0,
        rentalHandoversToday: 2,
        rentalReturnsToday: 1,
      });
      const [query, vars] = hasuraSystemService.executeQuery.mock.calls[0];
      expect(String(query)).toContain('DashboardToday');
      expect(String(query)).toContain('orders_aggregate');
      expect(String(query)).not.toContain('rental_requests');
      // 23:30Z is already Dec 5 in Douala (UTC+1).
      expect(vars).toMatchObject({
        businessId: 'biz-1',
        start: '2026-12-04T23:00:00.000Z',
        end: '2026-12-05T23:00:00.000Z',
        nonSale: [
          'pending_payment',
          'cancelled',
          'failed',
          'refunded',
          'refund_approved_full',
        ],
        handover: ['confirmed', 'reserved'],
        returns: ['active', 'awaiting_return'],
      });
    });

    it('adds net-priced orders at the business price (merchant_items_subtotal), not the buyer subtotal', async () => {
      hasuraSystemService.executeQuery.mockResolvedValue({
        orders_today: { aggregate: { count: 1, sum: { subtotal: '39.20' } } },
        orders_today_net: {
          aggregate: { count: 2, sum: { merchant_items_subtotal: '35.50' } },
        },
        handovers_today: { aggregate: { count: 0 } },
        returns_today: { aggregate: { count: 0 } },
      });
      const result = await (service as any).getTodayStats(
        'biz-1',
        'Africa/Douala',
        new Date('2026-12-04T10:00:00.000Z')
      );
      expect(result.salesToday).toBe(74.7);
      expect(result.ordersToday).toBe(3);
      const query = String(hasuraSystemService.executeQuery.mock.calls[0][0]);
      expect(query).toContain('pricing_version: { _lt: 2 }');
      expect(query).toContain('pricing_version: { _gte: 2 }');
      expect(query).not.toContain('total_amount');
    });

    it('falls back to Douala for a missing or invalid zone and zero for empty aggregates', async () => {
      hasuraSystemService.executeQuery.mockResolvedValue({});
      const now = new Date('2026-12-04T10:00:00.000Z');
      const result = await (service as any).getTodayStats('biz-1', 'Not/AZone', now);
      expect(result).toEqual({
        salesToday: 0,
        ordersToday: 0,
        salesLast7d: 0,
        ordersLast7d: 0,
        rentalHandoversToday: 0,
        rentalReturnsToday: 0,
      });
      const vars = hasuraSystemService.executeQuery.mock.calls[0][1];
      expect(vars.start).toBe('2026-12-03T23:00:00.000Z');
    });

    it('keeps a decimal subtotal and treats a junk count as zero', async () => {
      hasuraSystemService.executeQuery.mockResolvedValue({
        orders_today: {
          aggregate: { count: '4', sum: { subtotal: '15000.50' } },
        },
        handovers_today: { aggregate: { count: 'nope' } },
        returns_today: { aggregate: { count: null } },
      });
      const result = await (service as any).getTodayStats(
        'biz-1',
        'Africa/Douala',
        new Date('2026-12-04T10:00:00.000Z')
      );
      expect(result).toEqual({
        salesToday: 15000.5,
        ordersToday: 4,
        salesLast7d: 0,
        ordersLast7d: 0,
        rentalHandoversToday: 0,
        rentalReturnsToday: 0,
      });
    });
  });

  describe('Home stats ranges (last 7 days and today)', () => {
    it('adds 7-day sales and orders to the Today query, over the last 7 calendar days in the owner zone', async () => {
      hasuraSystemService.executeQuery.mockResolvedValue({
        orders_today: { aggregate: { count: 1, sum: { subtotal: '10.00' } } },
        orders_today_net: {
          aggregate: { count: 1, sum: { merchant_items_subtotal: '5.25' } },
        },
        orders_7d: { aggregate: { count: 4, sum: { subtotal: '100.10' } } },
        orders_7d_net: {
          aggregate: { count: 3, sum: { merchant_items_subtotal: '50.15' } },
        },
        handovers_today: { aggregate: { count: 0 } },
        returns_today: { aggregate: { count: 0 } },
      });
      // 03:30Z Dec 30 is still Dec 29 in Toronto (UTC-5).
      const result = await (service as any).getTodayStats(
        'biz-1',
        'America/Toronto',
        new Date('2026-12-30T03:30:00.000Z')
      );
      expect(result.salesToday).toBe(15.25);
      expect(result.ordersToday).toBe(2);
      expect(result.salesLast7d).toBe(150.25);
      expect(result.ordersLast7d).toBe(7);
      const [query, vars] = hasuraSystemService.executeQuery.mock.calls[0];
      expect(String(query)).toContain('orders_7d: orders_aggregate');
      expect(String(query)).toContain('orders_7d_net: orders_aggregate');
      // Toronto midnight Dec 29 = 05:00Z; 7 calendar days start Dec 23 00:00 EST = 05:00Z.
      expect(vars).toMatchObject({
        start: '2026-12-29T05:00:00.000Z',
        start7: '2026-12-23T05:00:00.000Z',
        end: '2026-12-30T05:00:00.000Z',
      });
    });

    it('counts views for today and the calendar 7 days in the owner zone, keeping the rolling 7-day count', async () => {
      hasuraSystemService.executeQuery.mockResolvedValue({
        total: { aggregate: { count: 40 } },
        last7d: { aggregate: { count: 12 } },
        today: { aggregate: { count: 2 } },
        calendar7d: { aggregate: { count: 9 } },
      });
      const result = await (service as any).getProductViewStats(
        'biz-1',
        'Africa/Douala',
        new Date('2026-12-29T10:00:00.000Z')
      );
      expect(result).toEqual({
        totalProductViews: 40,
        productViewsLast7d: 12,
        productViewsToday: 2,
        productViews7d: 9,
      });
      const [query, vars] = hasuraSystemService.executeQuery.mock.calls[0];
      expect(String(query)).toContain('today: item_view_events_aggregate');
      expect(String(query)).toContain('calendar7d: item_view_events_aggregate');
      expect(vars).toMatchObject({
        businessId: 'biz-1',
        todayStart: '2026-12-28T23:00:00.000Z',
        weekStart: '2026-12-22T23:00:00.000Z',
        end: '2026-12-29T23:00:00.000Z',
      });
    });

    it('counts likes for today and the last 7 days on active items in one request', async () => {
      hasuraSystemService.executeQuery.mockResolvedValue({
        items_aggregate: { aggregate: { sum: { likes_count: 27 } } },
        likes_today: { aggregate: { count: 1 } },
        likes_7d: { aggregate: { count: '4' } },
      });
      const result = await (service as any).getItemLikes(
        'biz-1',
        'Africa/Douala',
        new Date('2026-12-29T10:00:00.000Z')
      );
      expect(result).toEqual({
        totalItemLikes: 27,
        itemLikesToday: 1,
        itemLikesLast7d: 4,
      });
      const [query, vars] = hasuraSystemService.executeQuery.mock.calls[0];
      expect(String(query)).toContain('likes_today: user_item_likes_aggregate');
      expect(String(query)).toContain('likes_7d: user_item_likes_aggregate');
      expect(String(query)).toContain('status: { _eq: active }');
      expect(vars).toMatchObject({
        todayStart: '2026-12-28T23:00:00.000Z',
        weekStart: '2026-12-22T23:00:00.000Z',
        end: '2026-12-29T23:00:00.000Z',
      });
    });

    it('returns zero likes when the likes query fails, so Home still loads', async () => {
      hasuraSystemService.executeQuery.mockRejectedValue(new Error('boom'));
      const result = await (service as any).getItemLikes('biz-1', null);
      expect(result).toEqual({
        totalItemLikes: 0,
        itemLikesToday: 0,
        itemLikesLast7d: 0,
      });
    });
  });

  describe('mapCatalogModerationCounts', () => {
    it('keeps combined pending/rejected totals and exposes rental-only counts', () => {
      const mapped = (service as any).mapCatalogModerationCounts({
        pending: { aggregate: { count: 2 } },
        rejected: { aggregate: { count: 1 } },
        pending_rentals: { aggregate: { count: 3 } },
        rejected_rentals: { aggregate: { count: 4 } },
      });
      expect(mapped.pendingItemCount).toBe(5);
      expect(mapped.rejectedItemCount).toBe(5);
      expect(mapped.pendingRentalCount).toBe(3);
      expect(mapped.rejectedRentalCount).toBe(4);
    });

    it('exposes the declined item id only when exactly one sale item is declined', () => {
      const one = (service as any).mapCatalogModerationCounts({
        rejected: { aggregate: { count: 1 } },
        rejected_first: [{ id: 'item-9' }],
        rejected_rentals: { aggregate: { count: 3 } },
      });
      // Rentals do not hide the id: the id is for the sale item the Fix button opens.
      expect(one.rejectedItemId).toBe('item-9');
      const two = (service as any).mapCatalogModerationCounts({
        rejected: { aggregate: { count: 2 } },
        rejected_first: [{ id: 'item-9' }],
      });
      expect(two.rejectedItemId).toBeNull();
      const none = (service as any).mapCatalogModerationCounts({
        rejected: { aggregate: { count: 0 } },
        rejected_first: [],
      });
      expect(none.rejectedItemId).toBeNull();
    });

    it('asks for the first declined item with the same filter as the count', async () => {
      hasuraSystemService.executeQuery.mockResolvedValue({});
      await (service as any).getCatalogModerationCounts('biz-1');
      const query = String(hasuraSystemService.executeQuery.mock.calls[0][0]);
      const block = query.slice(
        query.indexOf('rejected_first: items('),
        query.indexOf('approved_rentals:')
      );
      expect(block).toContain('status: { _eq: active }');
      expect(block).toContain('moderation_status: { _eq: rejected }');
      expect(block).toContain('limit: 1');
    });

    it('counts only active, still-editable sale items and non-deleted rentals', async () => {
      hasuraSystemService.executeQuery.mockResolvedValue({
        approved: { aggregate: { count: 0 } },
        pending: { aggregate: { count: 0 } },
        rejected: { aggregate: { count: 0 } },
        approved_rentals: { aggregate: { count: 0 } },
        pending_rentals: { aggregate: { count: 0 } },
        rejected_rentals: { aggregate: { count: 0 } },
        latest_item: [],
        latest_rental: [],
      });

      await (service as any).getCatalogModerationCounts('biz-1');

      const call = hasuraSystemService.executeQuery.mock.calls.find(
        ([query]) => String(query).includes('DashboardCatalogReadiness')
      );
      expect(call).toBeDefined();
      const query = String(call?.[0]);
      expect(query).toContain('query DashboardCatalogReadiness');
      // Sale pending + rejected must match GET_ITEMS / the Items list (status=active).
      const pendingBlock = query.slice(
        query.indexOf('pending: items_aggregate'),
        query.indexOf('rejected: items_aggregate')
      );
      const rejectedBlock = query.slice(
        query.indexOf('rejected: items_aggregate'),
        query.indexOf('approved_rentals:')
      );
      expect(pendingBlock).toContain('status: { _eq: active }');
      expect(rejectedBlock).toContain('status: { _eq: active }');
      expect(rejectedBlock).toContain('moderation_status: { _eq: rejected }');
      // Soft-deleted rental items must not keep a declined listing on Home.
      const pendingRentals = query.slice(
        query.indexOf('pending_rentals:'),
        query.indexOf('rejected_rentals:')
      );
      const rejectedRentals = query.slice(
        query.indexOf('rejected_rentals:'),
        query.indexOf('latest_item:')
      );
      expect(pendingRentals).toContain('rental_item: { deleted_at: { _is_null: true } }');
      expect(rejectedRentals).toContain('rental_item: { deleted_at: { _is_null: true } }');
      expect(call?.[1]).toEqual({ businessId: 'biz-1' });
    });
  });

  describe('getReelCounts', () => {
    it('returns zeros when the reel aggregate query throws', async () => {
      hasuraSystemService.executeQuery.mockRejectedValue(new Error('hasura down'));

      await expect((service as any).getReelCounts('biz-1')).resolves.toEqual({
        reelCount: 0,
        approvedReelCount: 0,
        reelViewCount: 0,
        reelLikeCount: 0,
      });
    });
  });
});
