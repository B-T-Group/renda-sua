import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpException,
  HttpStatus,
  Logger,
  Optional,
  Param,
  Patch,
  Post,
  Query,
  Request,
  ValidationPipe,
} from '@nestjs/common';
import {
  ApiBody,
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ConfigurationsService } from '../admin/configurations.service';
import { RENDASUA_PLATFORM_HEADER } from '../agents/agent-location-claim.util';
import { Public } from '../auth/public.decorator';
import { DeliveryConfigService } from '../delivery-configs/delivery-configs.service';
import { HasuraUserService, type CreateOrderRequest } from '../hasura/hasura-user.service';
import { LoyaltyService } from '../loyalty/loyalty.service';
import { MessagingService } from '../messaging/messaging.service';
import { DeliveryPinShareService } from '../messaging/structured/delivery-pin-share.service';
import { QuickMessageService } from '../messaging/structured/quick-message.service';
import { resolveMetaActionSource } from '../meta-conversions/resolve-meta-action-source.util';
import { CheckoutPreflightService } from './checkout-preflight.service';
import {
  CheckoutPreflightDto,
  CheckoutPreflightResponseDto,
} from './dto/checkout-preflight.dto';
import { ReorderOrderResponseDto } from './dto/reorder-order.dto';
import { RetryDepositPaymentDto } from './dto/retry-deposit-payment.dto';
import { RetryOrderPaymentDto } from './dto/retry-order-payment.dto';
import { OrderAcceptanceService } from './order-acceptance.service';
import { OrderMarkReadyService } from './order-mark-ready.service';
import { OrderReorderService } from './order-reorder.service';
import { OrderStatusService } from './order-status.service';
import type {
  BatchOrderStatusChangeRequest,
  BatchOrderStatusChangeResult,
  CompleteDeliveryRequest,
  ConfirmOrderRequest,
  DeclineOrderOfferRequest,
  GetOrderRequest,
  OrderStatusChangeRequest,
} from './orders.service';
import { toCreateOrderHttpException } from './create-order-http-error';
import { OrdersService } from './orders.service';
import { BusinessOrderSalesService } from './business-order-sales.service';
import { ClientConfirmDeliveryService } from '../client-confirm-delivery/client-confirm-delivery.service';
import {
  ClientCouldNotConfirmDto,
  GenerateOverwriteCodeDto,
  ReportDeliveryProblemDto,
} from '../client-confirm-delivery/dto/client-confirm-delivery.dto';
import { OFFER_DECLINE_REASONS } from '../dedicated-agents/dedicated-agents.constants';
import { ReqContext } from '../auth/req-context.decorator';
import type { RequestContext } from '../auth/request-context';
import { isActivePersona } from '../users/persona.util';
import { requireUuid } from '../common/uuid.util';
import { parseOrdersListLimit } from './orders-list-limit.util';
import { MerchantPresenceService } from '../merchant-presence/merchant-presence.service';
import { parseOrdersPage } from './orders-list-page.util';

export interface UpdateOrderStatusRequest {
  status: string;
}

@ApiTags('Orders')
@Controller('orders')
@Throttle({ short: { limit: 30, ttl: 60000 } })
export class OrdersController {
  private readonly logger = new Logger(OrdersController.name);

  constructor(
    private readonly ordersService: OrdersService,
    private readonly orderStatusService: OrderStatusService,
    private readonly orderAcceptanceService: OrderAcceptanceService,
    private readonly orderMarkReadyService: OrderMarkReadyService,
    private readonly orderReorderService: OrderReorderService,
    private readonly deliveryConfigService: DeliveryConfigService,
    private readonly configurationsService: ConfigurationsService,
    private readonly loyaltyService: LoyaltyService,
    private readonly checkoutPreflightService: CheckoutPreflightService,
    private readonly hasuraUserService: HasuraUserService,
    private readonly messagingService: MessagingService,
    private readonly deliveryPinShareService: DeliveryPinShareService,
    private readonly quickMessageService: QuickMessageService,
    private readonly clientConfirmDelivery: ClientConfirmDeliveryService,
    private readonly businessOrderSalesService: BusinessOrderSalesService,
    @Optional() private readonly presence?: MerchantPresenceService,
  ) {}

  // -------------------------------------------------------------------------
  // Checkout preflight — registered BEFORE any parametric routes like /:id
  // -------------------------------------------------------------------------

  @Post('checkout/preflight')
  @Public()
  @Throttle({ short: { limit: 20, ttl: 60000 } })
  @ApiOperation({
    summary: 'Resolve checkout method and validate cart before order creation',
    description:
      'Returns the authoritative checkout method (STRIPE vs MOBILE_MONEY), verification method for guests, per-seller payment rails, allowed payment timings, and any blocking errors. Works for both guest (unauthenticated) and authenticated requests. Does NOT create any orders or transactions.',
  })
  @ApiBody({ type: CheckoutPreflightDto })
  @ApiResponse({ status: 200, type: CheckoutPreflightResponseDto })
  async resolveCheckoutPreflight(
    @ReqContext() ctx: RequestContext,
    @Body() dto: CheckoutPreflightDto,
    @Request() req: any,
    @Headers(RENDASUA_PLATFORM_HEADER) platform?: string
  ): Promise<CheckoutPreflightResponseDto> {
    const isAuthenticated = this.hasuraUserService.isConfigured(ctx);
    const ua = req.headers?.['user-agent'];
    const jwtUserId =
      ctx.userId && ctx.userId !== 'anonymous' ? ctx.userId : undefined;
    const pending = this.checkoutPreflightService.resolve(dto, isAuthenticated, {
      externalId: jwtUserId,
      clientIpAddress: req.ip,
      clientUserAgent: typeof ua === 'string' ? ua : undefined,
      actionSource: resolveMetaActionSource(platform),
      allowUserEnrichment: isAuthenticated && !!jwtUserId,
    });
    if (!this.presence) return pending;
    return this.presence.withCheckoutDelayNotes(await pending);
  }

  @Get('discount-codes/validate')
  @ApiOperation({ summary: 'Validate a discount code for checkout' })
  @ApiQuery({ name: 'code', required: true, type: String })
  @ApiResponse({
    status: 200,
    description: 'Discount code validation result',
    schema: {
      type: 'object',
      properties: {
        valid: { type: 'boolean' },
        discountPercentage: { type: 'number' },
        message: { type: 'string' },
      },
    },
  })
  async validateDiscountCode(@Query('code') code: string) {
    const clientId = await this.ordersService.getCurrentClientId();

    const result = await this.loyaltyService.validateDiscountCode(code || '');
    if (!result.valid || !result.percentage) {
      return {
        valid: false,
        discountPercentage: 0,
        message: 'Invalid or already used discount code',
      };
    }

    if (clientId && result.createdForClientId === clientId) {
      return {
        valid: false,
        discountPercentage: 0,
        message:
          "You can't use a discount code you generated yourself. Share it with a friend or family member instead.",
      };
    }

    return {
      valid: true,
      discountPercentage: result.percentage,
      message: 'Discount code is valid',
    };
  }

  @Post()
  @ApiOperation({ summary: 'Create order with multiple items' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              business_inventory_id: { type: 'string', format: 'uuid' },
              quantity: { type: 'number', minimum: 1 },
              item_variant_id: {
                type: 'string',
                format: 'uuid',
                description:
                  'Selected catalog variant when the item has multiple active variants',
              },
            },
            required: ['business_inventory_id', 'quantity'],
          },
        },
        delivery_address_id: { type: 'string', format: 'uuid' },
        fulfillment_method: {
          type: 'string',
          enum: ['delivery', 'pickup'],
          description:
            'delivery (default): ship to delivery_address_id; pickup: collect at business location, no delivery fee, requires pay_at_pickup.',
        },
        special_instructions: { type: 'string' },
        verified_agent_delivery: { type: 'boolean' },
        phone_number: { type: 'string' },
        mobile_payment_phone_id: {
          type: 'string',
          format: 'uuid',
          description:
            'Client Mobile Money registry phone to charge. Preferred over phone_number.',
        },
        requires_fast_delivery: { type: 'boolean' },
        payment_timing: {
          type: 'string',
          enum: ['pay_now', 'pay_at_delivery', 'pay_at_pickup'],
          description:
            'Client-selected payment timing. pay_now preserves current behavior; pay_at_delivery defers mobile payment until delivery; pay_at_pickup defers payment until business initiates at pickup.',
        },
        stripe_payment_method: {
          type: 'string',
          enum: ['payment_sheet'],
          description:
            'When set to payment_sheet on a Stripe-rail pay_now order, the response returns a PaymentIntent client secret for the native mobile PaymentSheet instead of a hosted Checkout URL.',
        },
        delivery_window: {
          type: 'object',
          properties: {
            slot_id: { type: 'string' },
            preferred_date: { type: 'string', format: 'date' },
            special_instructions: { type: 'string' },
          },
        },
        payer_country: {
          type: 'string',
          description:
            'ISO 3166-1 alpha-2 billing country of the payer. When it resolves to a Stripe country and the merchant settles in mobile money, the order is routed as a diaspora card payment and must be pay_now.',
        },
        alcohol_age_confirmed: {
          type: 'boolean',
          description:
            'Buyer ticked "I confirm I\'m of legal drinking age". Required (true) when any item is alcohol; otherwise the order is refused with ALCOHOL_AGE_CONFIRMATION_REQUIRED.',
        },
        sending_to_someone_else: {
          type: 'boolean',
          description:
            'Set when the recipient is a different person from the paying client.',
        },
        recipient_id: {
          type: 'string',
          format: 'uuid',
          description:
            'UUID of a saved recipient. When provided, overrides inline recipient fields.',
        },
        recipient: {
          type: 'object',
          description:
            'Local recipient contact. Stored on the order and used for SMS/WhatsApp updates and the delivery PIN without a payer login.',
          properties: {
            name: { type: 'string' },
            phone: {
              type: 'string',
              description:
                'Local or E.164 phone; normalized against the delivery country.',
            },
            email: { type: 'string' },
            notify_whatsapp: { type: 'boolean' },
          },
        },
      },
      required: ['items'],
    },
  })
  @ApiResponse({
    status: 201,
    description: 'Order created successfully',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        order: { type: 'object' },
        message: { type: 'string' },
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: 'Bad request - Invalid data or insufficient stock',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        error: { type: 'string' },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: 'Not found - User or address not found',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        error: { type: 'string' },
      },
    },
  })
  async createOrder(
    @Body() orderData: CreateOrderRequest,
    @Request() req?: any,
    @Headers(RENDASUA_PLATFORM_HEADER) platform?: string,
    @Headers('accept-language') acceptLanguage?: string
  ) {
    try {
      const isPickup = orderData.fulfillment_method === 'pickup';
      if (!isPickup && !orderData.delivery_address_id) {
        throw new HttpException(
          'Delivery address ID is required for delivery orders',
          HttpStatus.BAD_REQUEST
        );
      }

      // The service resolves the payment source and requires a phone only
      // when that source is Mobile Money.
      const orderDataWithMeta = this.withRequestMetaCapi(orderData, req, platform);
      const order = acceptLanguage
        ? await this.ordersService.createOrder(orderDataWithMeta, acceptLanguage)
        : await this.ordersService.createOrder(orderDataWithMeta);

      return {
        success: true,
        order,
        message: 'Order created successfully',
      };
    } catch (error: any) {
      throw toCreateOrderHttpException(error);
    }
  }

  @Patch(':id/status')
  @ApiOperation({
    summary: 'Update order status',
    description:
      'Cancellation must use POST /orders/cancel. Confirm must use POST /orders/confirm. PATCH with status=cancelled is routed to cancel; PATCH status=confirmed is rejected so the payout-phone gate and payment initiation cannot be skipped. PATCH status=ready_for_pickup is routed to complete_preparation (dispatch gate, designated-first offer).',
  })
  @ApiResponse({
    status: 409,
    description:
      'Order status was already updated (concurrent request or stale state)',
  })
  async updateOrderStatus(
    @Param('id') orderId: string,
    @Body() updateData: UpdateOrderStatusRequest
  ) {
    // Never apply cancelled via the generic status path — that skips payment
    // release and inventory restore. Route to the dedicated cancel flow.
    if (updateData.status === 'cancelled') {
      // Legacy PATCH path without collected reason; use "other" as fallback
      this.logger.warn(
        `Order ${orderId} cancelled via legacy PATCH without reason - use POST /orders/cancel instead`
      );
      return this.ordersService.cancelOrder({
        orderId,
        cancellationReasonId: 1, // "other" fallback for legacy path
        notes: 'Cancelled via legacy PATCH endpoint',
      });
    }
    // Never confirm via the generic status path — that skips the MoMo payout
    // phone gate, pay-after payment initiation, and delivery-window handling.
    if (updateData.status === 'confirmed') {
      throw new HttpException(
        {
          success: false,
          error: 'USE_CONFIRM_ENDPOINT',
          message:
            'Use POST /orders/confirm so the payout-phone gate, payment initiation, and delivery window run.',
        },
        HttpStatus.BAD_REQUEST
      );
    }

    // Never mark ready via the generic status path — that skips the pickup PIN,
    // ASAP re-anchor, dispatch_ready_at gate and designated-first offer.
    // Route to the same flow as POST /orders/complete_preparation.
    if (updateData.status === 'ready_for_pickup') {
      this.logger.warn(
        `Order ${orderId} marked ready via legacy PATCH - use POST /orders/complete_preparation instead`
      );
      return this.ordersService.completePreparation({ orderId });
    }

    try {
      const order = await this.orderStatusService.updateOrderStatus(
        orderId,
        updateData.status
      );

      return {
        success: true,
        order,
        message: 'Order status updated successfully',
      };
    } catch (error: any) {
      if (error instanceof HttpException) {
        throw error;
      }

      const errorMessage = error.message || 'Internal server error';
      let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;

      if (errorMessage.includes('Order not found')) {
        statusCode = HttpStatus.NOT_FOUND;
      } else if (
        errorMessage.includes('Invalid status transition') ||
        errorMessage.includes('Unauthorized') ||
        errorMessage.includes('Cancellations must use POST /orders/cancel') ||
        errorMessage.includes('Confirmations must use POST /orders/confirm')
      ) {
        statusCode = HttpStatus.BAD_REQUEST;
      }

      throw new HttpException(
        {
          success: false,
          error: errorMessage,
        },
        statusCode
      );
    }
  }

  @Get('acceptance/pending')
  @ApiOperation({
    summary: 'Get the business pending acceptance interrupt (if any)',
  })
  async getPendingAcceptance() {
    const user = await this.hasuraUserService.getUser();
    if (!isActivePersona(user, 'business') || !user.business?.id) {
      return { active: false, order: null, queue: [] };
    }
    return this.orderAcceptanceService.getPendingAcceptanceForBusiness(
      user.business.id
    );
  }

  @Post('busy')
  @ApiOperation({
    summary: 'Mark order as busy (higher demand / longer prep ETA)',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['orderId'],
      properties: { orderId: { type: 'string', format: 'uuid' } },
    },
  })
  async markBusy(@Body() body: { orderId?: string }) {
    const user = await this.hasuraUserService.getUser();
    if (!isActivePersona(user, 'business')) {
      throw new HttpException(
        'Only business users can mark an order busy',
        HttpStatus.FORBIDDEN
      );
    }
    const orderId = body?.orderId?.trim();
    if (!orderId) {
      throw new HttpException('orderId is required', HttpStatus.BAD_REQUEST);
    }
    return this.orderAcceptanceService.markBusy(orderId, user.id);
  }

  @Post('confirm')
  @ApiOperation({
    summary: 'Confirm an order (business only)',
    description:
      'Optionally accepts food_stock_updates so a kitchen can say how many portions of a dish are left after this order, or flag it as the last one, which takes the dish off the menu for the rest of the day. Eat-in orders may send table_id (one of the location tables, wins) or table_label (free text).',
  })
  async confirmOrder(@Body() request: ConfirmOrderRequest) {
    return this.ordersService.confirmOrder(request);
  }

  @Post(':id/table')
  @ApiOperation({
    summary: 'Assign, change or clear the table on an eat-in order (business only)',
    description:
      'Eat-in cooked-food orders only, while confirmed, preparing or ready_for_pickup. Send table_id (one of the location tables) or table_label (free text, max 40 characters); both empty clears it. The client gets a push when the table name is set or changed.',
  })
  @ApiParam({ name: 'id', description: 'Order ID' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        table_id: {
          type: 'string',
          format: 'uuid',
          nullable: true,
          description: 'One of the location tables; wins over table_label',
        },
        table_label: { type: 'string', nullable: true, maxLength: 40 },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Table saved' })
  @ApiResponse({ status: 400, description: 'Not an eat-in order, wrong status or invalid table' })
  async assignTable(
    @Param('id') orderId: string,
    @Body() body: { table_label?: string | null; table_id?: string | null }
  ) {
    return this.ordersService.assignOrderTable(
      orderId,
      body?.table_label ?? null,
      undefined,
      body?.table_id ?? null
    );
  }

  @Post(':id/arrived')
  @ApiOperation({
    summary: "Client says \"I'm here\" on their own eat-in order",
    description:
      "Eat-in orders only, while confirmed, preparing or ready_for_pickup. Tells the restaurant (push + in-app notice naming the table) that the client has arrived. A signal only: no location check, and payment is unchanged (Complete order still releases the money). Idempotent: a repeat returns changed:false and sends nothing.",
  })
  @ApiParam({ name: 'id', description: 'Order ID' })
  @ApiResponse({ status: 200, description: '{ success, order_id, client_arrived_at, changed }' })
  @ApiResponse({
    status: 400,
    description: 'ARRIVED_NOT_EAT_IN, ARRIVED_EAT_IN_UNAVAILABLE or ARRIVED_ORDER_NOT_ACTIVE',
  })
  @ApiResponse({ status: 403, description: 'Not the order owner' })
  async markClientArrived(@Param('id') orderId: string) {
    return this.ordersService.markClientArrived(orderId);
  }

  @Delete(':id/arrived')
  @ApiOperation({
    summary: "Client takes \"I'm here\" back",
    description:
      'Same guards as marking arrived. Idempotent and silent: no push, no notice. Returns changed:false when the client had not arrived.',
  })
  @ApiParam({ name: 'id', description: 'Order ID' })
  @ApiResponse({ status: 200, description: '{ success, order_id, client_arrived_at: null, changed }' })
  @ApiResponse({
    status: 400,
    description: 'ARRIVED_NOT_EAT_IN, ARRIVED_EAT_IN_UNAVAILABLE or ARRIVED_ORDER_NOT_ACTIVE',
  })
  @ApiResponse({ status: 403, description: 'Not the order owner' })
  async undoClientArrived(@Param('id') orderId: string) {
    return this.ordersService.undoClientArrived(orderId);
  }

  @Post('complete_preparation')
  @ApiOperation({
    summary: 'Mark order ready for pickup',
    description:
      'Business users can transition confirmed (or preparing) orders to ready_for_pickup in a single operation.',
  })
  async completePreparation(@Body() request: OrderStatusChangeRequest) {
    return this.ordersService.completePreparation(request);
  }

  @Post(':id/remind-ready')
  @ApiOperation({
    summary: 'Client asks business if order is ready (once per order)',
    description:
      'Sends the business a push and WhatsApp nudge. Allowed only while the order is confirmed.',
  })
  @ApiParam({ name: 'id', description: 'Order ID' })
  @ApiResponse({ status: 200, description: 'Reminder sent' })
  @ApiResponse({ status: 400, description: 'Order not confirmed' })
  @ApiResponse({ status: 409, description: 'Already reminded once' })
  async remindReady(@Param('id') orderId: string) {
    return this.orderMarkReadyService.remindReady(orderId);
  }

  @Post('batch/complete_preparation')
  @ApiOperation({
    summary: 'Mark multiple orders ready for pickup',
    description:
      'Business users can mark multiple confirmed or preparing orders as ready_for_pickup in a single operation.',
  })
  @ApiBody({
    description: 'Batch complete preparation request',
    type: Object,
  })
  @ApiResponse({
    status: 200,
    description: 'Batch complete preparation completed with per-order results',
    type: Object,
  })
  async completePreparationBatch(
    @Body() request: BatchOrderStatusChangeRequest
  ): Promise<BatchOrderStatusChangeResult> {
    return this.ordersService.completePreparationBatch(request);
  }

  @Post('pick_up')
  async pickUpOrder(@Body() request: OrderStatusChangeRequest) {
    return this.ordersService.pickUpOrder(request);
  }

  @Post('batch/pick_up')
  @ApiOperation({
    summary: 'Pick up multiple orders',
    description:
      'Assigned agents can mark multiple assigned_to_agent orders as picked_up in a single operation.',
  })
  @ApiBody({
    description: 'Batch pick up request',
    type: Object,
  })
  @ApiResponse({
    status: 200,
    description: 'Batch pick up completed with per-order results',
    type: Object,
  })
  async pickUpOrderBatch(
    @Body() request: BatchOrderStatusChangeRequest
  ): Promise<BatchOrderStatusChangeResult> {
    return this.ordersService.pickUpOrderBatch(request);
  }

  @Post('start_transit')
  async startTransit(@Body() request: OrderStatusChangeRequest) {
    return this.ordersService.startTransit(request);
  }

  @Post('batch/start_transit')
  @ApiOperation({
    summary: 'Start transit for multiple orders',
    description:
      'Assigned agents can transition multiple picked_up orders to in_transit in a single operation.',
  })
  @ApiBody({
    description: 'Batch start transit request',
    type: Object,
  })
  @ApiResponse({
    status: 200,
    description: 'Batch start transit completed with per-order results',
    type: Object,
  })
  async startTransitBatch(
    @Body() request: BatchOrderStatusChangeRequest
  ): Promise<BatchOrderStatusChangeResult> {
    return this.ordersService.startTransitBatch(request);
  }

  @Post('out_for_delivery')
  async outForDelivery(@Body() request: OrderStatusChangeRequest) {
    return this.ordersService.outForDelivery(request);
  }

  @Post('batch/out_for_delivery')
  @ApiOperation({
    summary: 'Mark multiple orders as out for delivery',
    description:
      'Assigned agents can transition multiple in_transit or picked_up orders to out_for_delivery in a single operation.',
  })
  @ApiBody({
    description: 'Batch out for delivery request',
    type: Object,
  })
  @ApiResponse({
    status: 200,
    description: 'Batch out for delivery completed with per-order results',
    type: Object,
  })
  async outForDeliveryBatch(
    @Body() request: BatchOrderStatusChangeRequest
  ): Promise<BatchOrderStatusChangeResult> {
    return this.ordersService.outForDeliveryBatch(request);
  }

  @Post('deliver')
  async deliverOrder(@Body() request: OrderStatusChangeRequest) {
    return this.ordersService.deliverOrder(request);
  }

  @Post('batch/deliver')
  @ApiOperation({
    summary: 'Deliver multiple orders',
    description:
      'Assigned agents can transition multiple out_for_delivery orders to delivered in a single operation.',
  })
  @ApiBody({
    description: 'Batch deliver request',
    type: Object,
  })
  @ApiResponse({
    status: 200,
    description: 'Batch deliver completed with per-order results',
    type: Object,
  })
  async deliverOrderBatch(
    @Body() request: BatchOrderStatusChangeRequest
  ): Promise<BatchOrderStatusChangeResult> {
    return this.ordersService.deliverOrderBatch(request);
  }

  @Post('complete')
  async completeOrder(@Body() request: OrderStatusChangeRequest) {
    return this.ordersService.completeOrder(request);
  }

  @Post('complete-delivery')
  @ApiOperation({
    summary: 'Complete delivery with PIN or overwrite code',
    description:
      'Agent completes order in one step (out_for_delivery → complete) by entering the client PIN or business overwrite code. On 3 wrong PIN attempts a strike is recorded; 3 strikes in the month suspends the agent.',
  })
  @ApiBody({
    description: 'Order ID and either pin or overwriteCode',
    schema: {
      type: 'object',
      required: ['orderId'],
      properties: {
        orderId: { type: 'string', format: 'uuid' },
        pin: { type: 'string', description: '4-digit delivery PIN' },
        overwriteCode: { type: 'string', description: 'Overwrite code from business' },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Delivery completed successfully' })
  @ApiResponse({ status: 403, description: 'Invalid PIN, max attempts reached, or account suspended' })
  async completeDelivery(@Body() request: CompleteDeliveryRequest) {
    return this.ordersService.completeDelivery(request);
  }

  @Post(':id/mark-delivered')
  @ApiOperation({
    summary: 'Agent marks a delivery as arrived (client-confirm flow)',
    description:
      'Sets awaiting_client_confirmation and notifies the client (push) and gift recipient (WhatsApp/SMS). Mid-flight PIN orders must use complete-delivery.',
  })
  @ApiParam({ name: 'id', description: 'Order ID' })
  @ApiResponse({ status: 200, description: 'Waiting for client confirmation' })
  async markDelivered(@Param('id') orderId: string) {
    return this.clientConfirmDelivery.markDelivered(orderId);
  }

  @Post(':id/confirm-receipt')
  @ApiOperation({
    summary: 'Client confirms they received the delivery',
    description:
      'Completes a delivery order and settles payouts once (out_for_delivery / awaiting_client_confirmation / pending_auto_complete). Gift buyers may confirm on the recipient\'s behalf (OQ1 flag, default on). Shipping orders in shipped / in_delivery still complete via this same path.',
  })
  @ApiParam({ name: 'id', description: 'Order ID' })
  @ApiResponse({ status: 200, description: 'Order completed' })
  async confirmReceipt(@Param('id') orderId: string) {
    return this.clientConfirmDelivery.confirmReceipt(orderId);
  }

  @Post(':id/report-delivery-problem')
  @ApiOperation({
    summary: 'Report a problem with a delivery instead of confirming',
    description:
      'Report an issue or a failed delivery. Before completion: sets disputed (auto-complete paused, agent hold stays locked) and opens a support case. After completion: accepted inside the report window as a claim. Legacy body { description } still works.',
  })
  @ApiParam({ name: 'id', description: 'Order ID' })
  async reportDeliveryProblem(
    @Param('id') orderId: string,
    @Body() body: ReportDeliveryProblemDto
  ) {
    return this.clientConfirmDelivery.reportProblem(
      orderId,
      body?.type
        ? {
            type: body.type,
            reason: body.reason ?? 'other',
            note: body.note ?? body.description,
            photoUrls: body.photoUrls,
            itemIds: body.itemIds,
          }
        : body?.description
    );
  }

  @Post(':id/client-could-not-confirm')
  @ApiOperation({
    summary: 'Stripe-rail only: agent photo fallback when the client cannot confirm',
    description:
      'After the grace period, the assigned agent submits ≥1 geotagged photo. Sets pending_auto_complete with a per-market deadline (default 2h). Rejected on non-Stripe markets.',
  })
  @ApiParam({ name: 'id', description: 'Order ID' })
  async clientCouldNotConfirm(
    @Param('id') orderId: string,
    @Body() body: ClientCouldNotConfirmDto
  ) {
    return this.clientConfirmDelivery.submitCouldNotConfirm(orderId, body.photos);
  }

  @Get(':id/delivery-confirmation')
  @ApiOperation({
    summary: 'Client-confirm delivery state for mobile/web',
    description:
      'Grace remaining, Stripe vs non-Stripe fallback visibility, proof photos, and OQ1 gift-buyer flag.',
  })
  @ApiParam({ name: 'id', description: 'Order ID' })
  async getDeliveryConfirmation(@Param('id') orderId: string) {
    return this.clientConfirmDelivery.getState(orderId);
  }

  @Post(':id/cash-delivery/agent-confirm-merchant-paid')
  @ApiOperation({
    summary: 'Internal agent confirms paying the merchant in cash at pickup (Cash at Delivery)',
  })
  @ApiParam({ name: 'id', description: 'Order ID' })
  async agentConfirmMerchantCashPaid(@Param('id') orderId: string) {
    return this.ordersService.confirmMerchantCashPaidByAgent(orderId);
  }

  @Post(':id/cash-delivery/merchant-confirm-cash-received')
  @ApiOperation({
    summary: 'Merchant confirms receiving cash from the internal agent at pickup (Cash at Delivery)',
  })
  @ApiParam({ name: 'id', description: 'Order ID' })
  async merchantConfirmCashReceived(@Param('id') orderId: string) {
    return this.ordersService.confirmMerchantCashReceived(orderId);
  }

  @Post(':id/cash-delivery/collect-and-complete')
  @ApiOperation({
    summary: 'Internal agent confirms collecting cash from the client and completes delivery (Cash at Delivery)',
  })
  @ApiParam({ name: 'id', description: 'Order ID' })
  async collectCashAndCompleteDelivery(
    @Param('id') orderId: string,
    @Body() body?: { notes?: string }
  ) {
    return this.ordersService.collectClientCashAndCompleteDelivery(
      orderId,
      body?.notes
    );
  }

  @Post(':id/initiate-pay-at-delivery-payment')
  @ApiOperation({
    summary: 'Initiate pay-at-delivery mobile payment (agent only)',
    description:
      'For pay-at-delivery orders, the assigned agent triggers a mobile payment request at the doorstep. On successful payment the order moves to awaiting_client_confirmation (never direct complete). Mid-flight PIN orders still complete on payment.',
  })
  @ApiResponse({ status: 200, description: 'Payment request initiated' })
  @ApiResponse({ status: 400, description: 'Invalid order state or missing data' })
  @ApiResponse({ status: 403, description: 'Not authorized for this order' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        phone_number: {
          type: 'string',
          description:
            'Optional override phone number to receive the payment request (E.164).',
        },
      },
    },
  })
  async initiatePayAtDeliveryPayment(
    @Param('id') orderId: string,
    @Body() body: { phone_number?: string }
  ) {
    return this.ordersService.initiatePayAtDeliveryPayment(
      orderId,
      body?.phone_number
    );
  }

  @Post(':id/client-cash-delivery-payment')
  @ApiOperation({
    summary: 'Start a doorstep Mobile Money payment for a Pay on delivery order (client only)',
    description:
      'The client of a Cash at Delivery order starts the same Mobile Money request as the assigned agent. A live pending request is reused. The order completes only when Mobile Money succeeds.',
  })
  @ApiBody({ required: false, type: RetryOrderPaymentDto })
  async initiateClientCashDeliveryPayment(
    @Param('id') orderId: string,
    @Body(new ValidationPipe({ transform: true })) body?: RetryOrderPaymentDto,
    @Headers('idempotency-key') idempotencyKeyHeader?: string
  ) {
    return this.ordersService.initiateClientCashDeliveryPayment(orderId, {
      phoneNumber: body?.phone_number,
      idempotencyKey: idempotencyKeyHeader?.trim() || body?.idempotency_key,
    });
  }

  @Post(':id/initiate-pay-at-pickup-payment')
  @ApiOperation({
    summary: 'Initiate pay-at-pickup mobile payment (client or business)',
    description:
      'For pay-at-pickup orders in ready_for_pickup, the customer (or the store as fallback) triggers a mobile payment request. On successful payment callback, the order is settled and marked complete.',
  })
  @ApiResponse({ status: 200, description: 'Payment request initiated' })
  @ApiResponse({ status: 400, description: 'Invalid order state or missing data' })
  @ApiResponse({ status: 403, description: 'Not authorized for this order' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        phone_number: {
          type: 'string',
          description:
            'Optional override phone number to receive the payment request (E.164).',
        },
      },
    },
  })
  async initiatePayAtPickupPayment(
    @Param('id') orderId: string,
    @Body() body: { phone_number?: string }
  ) {
    return this.ordersService.initiatePayAtPickupPayment(
      orderId,
      body?.phone_number
    );
  }

  @Post(':id/complete-pickup')
  @ApiOperation({
    summary: 'Client completes a store-pickup order (no PIN)',
    description:
      'When ready_for_pickup: if paid/authorized, settles merchant and commission and completes. If pay_at_pickup with remainder due, initiates MoMo remainder; completion follows payment callback.',
  })
  @ApiParam({ name: 'id', description: 'Order ID' })
  @ApiResponse({ status: 200, description: 'Order completed or payment requested' })
  @ApiResponse({ status: 400, description: 'Invalid order state' })
  @ApiResponse({ status: 402, description: 'Payment required' })
  @ApiResponse({ status: 403, description: 'Not authorized' })
  async completeClientPickup(@Param('id') orderId: string) {
    return this.ordersService.completeClientPickup(orderId);
  }

  @Post(':id/mark-paid-in-cash-exception')
  @ApiOperation({
    summary: 'Mark pay-at-delivery order as paid in cash (exception, agent only)',
    description:
      'Fallback when mobile payment fails at delivery. Marks the order complete operationally and flags it for business manual reconciliation.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        notes: { type: 'string' },
      },
    },
  })
  async markPaidInCashException(
    @Param('id') orderId: string,
    @Body() body: { notes?: string }
  ) {
    return this.ordersService.markPaidInCashException(orderId, body?.notes);
  }

  @Post(':id/reconcile-cash-exception')
  @ApiOperation({
    summary: 'Reconcile a cash-exception order via mobile payment (business only)',
    description:
      'Starts mobile money collection from the given payer phone. On success, the payment callback settles business/agent/rendasua shares without posting to the client wallet.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['customerPhone'],
      properties: {
        customerPhone: {
          type: 'string',
          description: 'MSISDN to charge (external payer; not recorded on client account)',
        },
        reference: { type: 'string' },
        notes: { type: 'string' },
      },
    },
  })
  async reconcileCashException(
    @Param('id') orderId: string,
    @Body() body: { customerPhone: string; reference?: string; notes?: string }
  ) {
    return this.ordersService.reconcileCashException(
      orderId,
      body.customerPhone,
      body?.reference,
      body?.notes
    );
  }

  @Get(':id/delivery-pin')
  @ApiOperation({
    summary: 'Get delivery PIN (client only, one-time)',
    description: 'Returns the 4-digit delivery PIN for the order. Only the order client can call this; PIN is returned once then invalidated.',
  })
  @ApiResponse({ status: 200, description: 'PIN returned' })
  @ApiResponse({ status: 410, description: 'PIN already retrieved or expired' })
  async getDeliveryPin(@Param('id') orderId: string) {
    return this.ordersService.getDeliveryPinForClient(orderId);
  }

  @Post(':id/delivery-overwrite-code')
  @ApiOperation({
    summary: 'Generate overwrite code (business only)',
    description:
      'Business/support overwrite (audited). Requires a reason on client-confirm orders. Not used in the agent default UI.',
  })
  @ApiBody({ type: GenerateOverwriteCodeDto, required: false })
  @ApiResponse({ status: 200, description: 'Overwrite code generated' })
  async generateDeliveryOverwriteCode(
    @Param('id') orderId: string,
    @Body() body: GenerateOverwriteCodeDto
  ) {
    return this.ordersService.generateDeliveryOverwriteCode(orderId, body?.reason);
  }

  @Get(':orderId/cancellation-preview')
  @ApiOperation({
    summary: 'Get cancellation preview for an order',
    description:
      'Returns cancellation eligibility, refund details, consequences, and available reasons WITHOUT cancelling the order. Call this before showing the cancellation confirmation UI.',
  })
  @ApiParam({ name: 'orderId', description: 'Order UUID', type: String })
  @ApiResponse({
    status: 200,
    description: 'Cancellation preview returned',
    schema: {
      type: 'object',
      properties: {
        canCancel: { type: 'boolean' },
        reasonIfBlocked: { type: 'string' },
        refundType: {
          type: 'string',
          enum: ['full', 'partial', 'none', 'wallet_credit'],
        },
        refundAmount: { type: 'number' },
        refundCurrency: { type: 'string' },
        cancellationFee: { type: 'number' },
        estimatedRefundProcessingTime: { type: 'string' },
        paymentSource: { type: 'string' },
        cancellationConsequences: {
          type: 'array',
          items: { type: 'string' },
        },
        availableCancellationReasons: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'number' },
              value: { type: 'string' },
              display: { type: 'string' },
            },
          },
        },
      },
    },
  })
  @ApiResponse({ status: 403, description: 'Unauthorized' })
  @ApiResponse({ status: 404, description: 'Order not found' })
  async getCancellationPreview(@Param('orderId') orderId: string) {
    return this.ordersService.getCancellationPreview(orderId);
  }

  @Post(':orderId/fail-pickup')
  @ApiOperation({
    summary: 'Mark cooked-food pickup as failed',
    description:
      'Business marks a ready cooked-food order as failed. Retains country cancellation fee and enqueues partial client refund.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['failure_reason_id'],
      properties: {
        failure_reason_id: { type: 'string', format: 'uuid' },
        notes: { type: 'string' },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Pickup marked as failed' })
  async failPickup(
    @Param('orderId') orderId: string,
    @Body() body: { failure_reason_id: string; notes?: string }
  ) {
    return this.ordersService.failPickup({
      orderId,
      failure_reason_id: body.failure_reason_id,
      notes: body.notes,
    });
  }

  @Get('cash-pickup/standing')
  @ApiOperation({
    summary: 'Get authenticated client Cash at Pickup standing',
    description:
      'Returns active 90-day no-show strikes, open Cash at Pickup order count, and cooldown/disabled state.',
  })
  @ApiResponse({ status: 200, description: 'Client Cash at Pickup standing' })
  getMyCashPickupStanding() {
    return this.ordersService.getMyCashPickupStanding();
  }

  @Post(':orderId/complete-cash-pickup')
  @ApiOperation({
    summary: 'Complete a Cash at Pickup order after receiving cash',
    description:
      'Business owner completes a ready_for_pickup Cash at Pickup order upon receiving cash. Zero commission, zero service fee, zero wallet movement.',
  })
  @ApiParam({ name: 'orderId', description: 'Order ID' })
  @ApiResponse({ status: 200, description: 'Cash at Pickup order completed' })
  completeCashPickupOrder(@Param('orderId') orderId: string) {
    return this.ordersService.completeCashPickupOrder(orderId);
  }

  @Post(':orderId/cash-pickup-strike/dispute')
  @ApiOperation({
    summary: 'Dispute a Cash at Pickup no-show strike within 24 hours',
    description:
      'Client submits a dispute explanation within 24 hours of a recorded no-show strike.',
  })
  @ApiParam({ name: 'orderId', description: 'Order ID' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['notes'],
      properties: {
        notes: { type: 'string' },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Strike dispute submitted' })
  disputeCashPickupStrike(
    @Param('orderId') orderId: string,
    @Body() body: { notes: string }
  ) {
    return this.ordersService.disputeCashPickupStrike(orderId, body?.notes);
  }

  @Get(':orderId/pickup-noshow')
  @ApiOperation({
    summary: 'Preview a pickup no-show cancel',
    description:
      'Business only. Returns whether the ready-for-pickup window has elapsed and the penalty: the cancellation fee split for a paid pay-now pickup, or depositForfeitAmount (noshowPenalty=deposit, no fee) for an unpaid pay-at-pickup order with a held reservation deposit.',
  })
  @ApiParam({ name: 'orderId', description: 'Order ID' })
  @ApiResponse({ status: 200, description: 'No-show preview' })
  getPickupNoshow(@Param('orderId') orderId: string) {
    return this.ordersService.getPickupNoshowPreview(orderId);
  }

  @Post(':orderId/pickup-reminder')
  @ApiOperation({
    summary: 'Remind the client to collect a ready pickup order',
    description: 'Push and WhatsApp. Cooldown is 30 minutes.',
  })
  @ApiParam({ name: 'orderId', description: 'Order ID' })
  @ApiResponse({ status: 200, description: 'Reminder sent' })
  sendPickupReminder(@Param('orderId') orderId: string) {
    return this.ordersService.sendPickupReminder(orderId);
  }

  @Post(':orderId/cancel-uncollected-pickup')
  @ApiOperation({
    summary: 'Cancel a pickup the client did not collect',
    description:
      'Allowed only after pickup_noshow_cancel_hours (1-168, default 2) in ready_for_pickup. Paid pay-now pickup: charges the client cancellation fee, half to the merchant. Unpaid pay-at-pickup with a held reservation deposit: no fee, the deposit is forfeited to Rendasua. Paid classic pay-at-pickup/delivery orders are rejected (400).',
  })
  @ApiParam({ name: 'orderId', description: 'Order ID' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['failure_reason_id'],
      properties: {
        failure_reason_id: { type: 'string', format: 'uuid' },
        notes: { type: 'string' },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Uncollected pickup cancelled' })
  cancelUncollectedPickup(
    @Param('orderId') orderId: string,
    @Body() body: { failure_reason_id: string; notes?: string }
  ) {
    return this.ordersService.cancelUncollectedPickup({
      orderId,
      failure_reason_id: body.failure_reason_id,
      notes: body.notes,
    });
  }

  @Post('cancel')
  @ApiOperation({
    summary: 'Cancel an order',
    description:
      'Cancel an order. Clients can cancel orders before pickup by delivery agent. Cancellation fees may apply for confirmed orders.',
  })
  @ApiBody({
    description: 'Order cancellation request',
    schema: {
      type: 'object',
      properties: {
        orderId: {
          type: 'string',
          description: 'Order ID to cancel',
          example: 'order-123',
        },
        cancellationReasonId: {
          type: 'number',
          description: 'ID from order_cancellation_reasons lookup table (required)',
          example: 1,
        },
        notes: {
          type: 'string',
          description: 'Optional free-text notes (required when reason is "other")',
          example: 'Changed my mind after thinking it over',
        },
      },
      required: ['orderId', 'cancellationReasonId'],
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Order cancelled successfully',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        order: {
          type: 'object',
          properties: {
            id: { type: 'string', example: 'order-123' },
            order_number: { type: 'string', example: 'ORD-20241201-000001' },
            current_status: { type: 'string', example: 'cancelled' },
          },
        },
        message: { type: 'string', example: 'Order cancelled successfully' },
        cancellationFee: { type: 'number', example: 500 },
        refundAmount: { type: 'number', example: 4500 },
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: 'Cannot cancel order in current status',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: false },
        error: {
          type: 'string',
          example:
            'Cannot cancel order in picked_up status. Orders can only be cancelled before pickup by delivery agent.',
        },
      },
    },
  })
  @ApiResponse({
    status: 403,
    description: 'Unauthorized to cancel this order',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: false },
        error: { type: 'string', example: 'Unauthorized to cancel this order' },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: 'Order not found',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: false },
        error: { type: 'string', example: 'Order not found' },
      },
    },
  })
  async cancelOrder(@Body() request: OrderStatusChangeRequest) {
    return this.ordersService.cancelOrder(request);
  }

  @Post('switch-to-pickup')
  @ApiOperation({
    summary: 'Switch an order to store pickup (delivery fee waived)',
    description:
      'Client-only fallback after dispatch escalation could not find a delivery agent (orders.dispatch_exhausted_at set). Switches fulfillment_method to pickup and waives the delivery fee.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['orderId'],
      properties: {
        orderId: { type: 'string', format: 'uuid' },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Order switched to store pickup' })
  @ApiResponse({ status: 400, description: 'Order not eligible to switch to pickup' })
  @ApiResponse({ status: 403, description: 'Unauthorized to modify this order' })
  @ApiResponse({ status: 404, description: 'Order not found' })
  async switchToPickup(@Body() body: { orderId: string }) {
    return this.ordersService.switchToPickup(body.orderId);
  }

  @Post('refund')
  async refundOrder(@Body() request: OrderStatusChangeRequest) {
    return this.ordersService.refundOrder(request);
  }

  // The business Orders screens refresh this list on every live order event,
  // so it gets a higher limit than the rest of the controller.
  @Get()
  @Throttle({ short: { limit: 60, ttl: 60000 } })
  @ApiOperation({
    summary: 'List orders for the current user',
    description:
      'Without paging params this returns the full list (newest first). Send page_size, or before_created_at with before_id, to get one keyset page (default 20, max 50) plus has_more and next_cursor.',
  })
  @ApiQuery({ name: 'before_created_at', required: false, type: String })
  @ApiQuery({ name: 'before_id', required: false, type: String })
  @ApiQuery({ name: 'page_size', required: false, type: Number })
  async getOrders(
    @Query('filters') filters?: string,
    @Query('limit') limit?: string,
    @Query('before_created_at') beforeCreatedAt?: string,
    @Query('before_id') beforeId?: string,
    @Query('page_size') pageSize?: string
  ) {
    try {
      const parsedFilters = this.parseListFilters(filters);
      const page = parseOrdersPage({
        before_created_at: beforeCreatedAt,
        before_id: beforeId,
        page_size: pageSize,
      });
      if (page) {
        const result = await this.ordersService.getOrdersPage(
          parsedFilters,
          page
        );
        return { success: true, ...result };
      }
      const orders = await this.ordersService.getOrders(
        parsedFilters,
        parseOrdersListLimit(limit)
      );
      return { success: true, orders };
    } catch (error: any) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException(
        { success: false, error: error.message || 'Internal server error' },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  // Registered before the parametric ':id' route.
  @Get('sales')
  @ApiOperation({
    summary: "Business sales for a period: summary, the period's orders and sales by item",
    description:
      'Business only. period = today (default) | yesterday | 7d | 30d in the owner timezone (same "today" as GET /dashboard/aggregates). Optional location filter (location, businessLocationId or business_location_id) and status = all (default) | active | completed. Amounts are the business own item prices and item tax only.',
  })
  @ApiQuery({ name: 'period', required: false, enum: ['today', 'yesterday', '7d', '30d'] })
  @ApiQuery({ name: 'location', required: false, type: String })
  @ApiQuery({ name: 'status', required: false, enum: ['all', 'active', 'completed'] })
  async getOrdersSales(
    @Query('period') period?: string,
    @Query('location') location?: string,
    @Query('businessLocationId') businessLocationId?: string,
    @Query('business_location_id') business_location_id?: string,
    @Query('status') status?: string
  ) {
    return this.businessOrderSalesService.getForBusinessOwner({
      period,
      location,
      businessLocationId,
      business_location_id,
      status,
    });
  }

  // Registered before the parametric ':id' route.
  @Get('summary')
  @Throttle({ short: { limit: 60, ttl: 60000 } })
  @ApiOperation({
    summary: 'Counts of active, completed, cancelled and failed orders',
    description:
      'Business only. Same business scope and filters as GET /orders (for example one location).',
  })
  @ApiQuery({ name: 'filters', required: false, type: String })
  async getOrdersSummary(@Query('filters') filters?: string) {
    const summary = await this.ordersService.getOrdersSummary(
      this.parseListFilters(filters)
    );
    return { success: true, summary };
  }

  private parseListFilters(filters?: string): any {
    if (!filters) return undefined;
    try {
      return JSON.parse(filters);
    } catch {
      throw new HttpException('Invalid filters JSON', HttpStatus.BAD_REQUEST);
    }
  }

  @Get('open')
  @ApiOperation({ summary: 'List open orders for the authenticated agent' })
  @ApiResponse({
    status: 200,
    description:
      'Open delivery orders. Unverified agents get country-level preview with canClaim false. Verified agents with country+state filter by region; verified with country only still list by country with canClaim true.',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        orders: { type: 'array', items: { type: 'object' } },
        canClaim: { type: 'boolean', example: true },
        previewMode: {
          type: 'string',
          enum: ['country', 'region'],
          nullable: true,
        },
      },
    },
  })
  async getOpenOrders() {
    return this.ordersService.getOpenOrders();
  }

  @Get('number/:orderNumber')
  @ApiOperation({ summary: 'Get order details by order number' })
  @ApiResponse({
    status: 200,
    description: 'Order retrieved successfully',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        order: { type: 'object' },
        message: { type: 'string', example: 'Order retrieved successfully' },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: 'Order not found',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: false },
        message: { type: 'string', example: 'Order not found' },
      },
    },
  })
  async getOrderByNumber(@Param('orderNumber') orderNumber: string) {
    try {
      const order = await this.ordersService.getOrderByNumber(orderNumber);
      return {
        success: true,
        order,
        message: 'Order retrieved successfully',
      };
    } catch (error: any) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException(
        'Failed to retrieve order',
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  @Public()
  @Get('fast-delivery-config')
  @ApiOperation({
    summary: 'Get fast delivery configuration for a country',
    description:
      'Retrieves fast delivery settings including fees, timing, and operating hours for a specific country',
  })
  @ApiQuery({
    name: 'countryCode',
    required: true,
    type: String,
    description:
      'Country code to get fast delivery configuration for (e.g., GA for Gabon)',
    example: 'GA',
  })
  @ApiQuery({
    name: 'stateCode',
    required: false,
    type: String,
    description:
      'State/province code to get fast delivery configuration for (e.g., Littoral)',
    example: 'Littoral',
  })
  @ApiResponse({
    status: 200,
    description: 'Fast delivery configuration retrieved successfully',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        config: {
          type: 'object',
          properties: {
            enabled: { type: 'boolean', example: true },
            fee: { type: 'number', example: 2000 },
            minHours: { type: 'number', example: 2 },
            maxHours: { type: 'number', example: 4 },
            operatingHours: {
              type: 'object',
              properties: {
                monday: {
                  type: 'object',
                  properties: {
                    start: { type: 'string', example: '08:00' },
                    end: { type: 'string', example: '20:00' },
                    enabled: { type: 'boolean', example: true },
                  },
                },
                tuesday: {
                  type: 'object',
                  properties: {
                    start: { type: 'string', example: '08:00' },
                    end: { type: 'string', example: '20:00' },
                    enabled: { type: 'boolean', example: true },
                  },
                },
              },
            },
          },
        },
        message: {
          type: 'string',
          example: 'Fast delivery configuration retrieved successfully',
        },
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid country code',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: false },
        error: { type: 'string', example: 'Country code is required' },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: 'No fast delivery configuration found for country',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: false },
        error: {
          type: 'string',
          example: 'No fast delivery configuration found for country GA',
        },
      },
    },
  })
  async getFastDeliveryConfig(
    @Query('countryCode') countryCode: string,
    @Query('stateCode') stateCode?: string
  ) {
    try {
      if (!countryCode) {
        throw new HttpException(
          'Country code is required',
          HttpStatus.BAD_REQUEST
        );
      }

      const fastDeliveryConfig =
        await this.deliveryConfigService.getFastDeliveryConfig(countryCode);

      if (!fastDeliveryConfig || !fastDeliveryConfig.enabled) {
        throw new HttpException(
          `Fast delivery is not available for country ${countryCode}`,
          HttpStatus.NOT_FOUND
        );
      }

      const config = {
        enabled: fastDeliveryConfig.enabled,
        fee: fastDeliveryConfig.baseFee,
        minHours: 12,
        maxHours: fastDeliveryConfig.sla,
        operatingHours: fastDeliveryConfig.serviceHours,
      };

      return {
        success: true,
        config,
        message: 'Fast delivery configuration retrieved successfully',
      };
    } catch (error: any) {
      if (error instanceof HttpException) {
        throw error;
      }

      const errorMessage = error.message || 'Internal server error';
      let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;

      if (errorMessage.includes('Country code is required')) {
        statusCode = HttpStatus.BAD_REQUEST;
      } else if (
        errorMessage.includes('No fast delivery configuration found')
      ) {
        statusCode = HttpStatus.NOT_FOUND;
      }

      throw new HttpException(
        {
          success: false,
          error: errorMessage,
        },
        statusCode
      );
    }
  }

  @Get(':orderId/agent-earnings')
  @ApiOperation({ summary: 'Get agent earnings for an order' })
  @ApiResponse({
    status: 200,
    description: 'Agent earnings for the order',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        earnings: {
          type: 'object',
          properties: {
            totalEarnings: { type: 'number' },
            baseDeliveryCommission: { type: 'number' },
            perKmDeliveryCommission: { type: 'number' },
            currency: { type: 'string' },
          },
        },
        message: { type: 'string' },
      },
    },
  })
  @ApiResponse({ status: 403, description: 'Forbidden - not the assigned agent' })
  @ApiResponse({ status: 404, description: 'Order not found' })
  async getOrderAgentEarnings(@Param('orderId') orderId: string) {
    try {
      return await this.ordersService.getOrderAgentEarnings(orderId);
    } catch (error: any) {
      if (error instanceof HttpException) {
        throw error;
      }
      const errorMessage = error.message || 'Failed to get agent earnings';
      let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
      if (errorMessage.includes('Order not found')) {
        statusCode = HttpStatus.NOT_FOUND;
      } else if (
        errorMessage.includes('Unauthorized') ||
        errorMessage.includes('Only agents')
      ) {
        statusCode = HttpStatus.FORBIDDEN;
      }
      throw new HttpException(
        { success: false, error: errorMessage },
        statusCode
      );
    }
  }

  @Get(':orderId/claim-availability')
  @ApiOperation({
    summary: 'Check if order is available to claim',
    description:
      'Returns pre-claim eligibility details for an agent including open status, hold amount, and top-up requirement.',
  })
  @ApiParam({
    name: 'orderId',
    required: true,
    type: String,
    description: 'Order ID to validate claim availability',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'Claim availability computed successfully',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        orderOpenStatus: { type: 'boolean', example: true },
        hasEnoughFundsForHold: { type: 'boolean', example: true },
        needsTopUpToClaim: { type: 'boolean', example: false },
        holdAmount: { type: 'number', example: 1200 },
        message: {
          type: 'string',
          example: 'Order is open and available to claim',
        },
      },
    },
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden - only agents can claim orders',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: false },
        error: { type: 'string', example: 'Only agent users can claim orders' },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: 'Order not found',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: false },
        error: { type: 'string', example: 'Order not found' },
      },
    },
  })
  async checkOrderClaimAvailability(
    @Param('orderId') orderId: string,
    @Headers(RENDASUA_PLATFORM_HEADER) platform?: string
  ) {
    return this.ordersService.checkOrderClaimAvailability(orderId, platform);
  }

  @Get('designated/mine')
  @ApiOperation({ summary: 'Designated agent first: my early offers and upcoming designated orders' })
  async listDesignatedForAgent() {
    return this.ordersService.listDesignatedForAgent();
  }

  // Must stay above @Get(':id'): Nest matches routes in declaration order, so
  // a later single-segment GET would be captured as an order id.
  @Get('cancellation-fee')
  @ApiOperation({
    summary: 'Get cancellation fee (percentage of item subtotal) for an order or country',
    description:
      'Cancellation fee is `cancellation_fee_percent`% of the item subtotal after discounts (excludes delivery fee and tax). With `orderId` the exact fee for that order is returned (0 for pay-at-delivery / pay-at-pickup orders); with only `country` the configured percent is returned and `cancellationFee` is null.',
  })
  @ApiQuery({
    name: 'country',
    required: true,
    type: String,
    description: 'Country code (ISO 3166-1 alpha-2)',
    example: 'GA',
  })
  @ApiQuery({
    name: 'orderId',
    required: false,
    type: String,
    description: 'Order to compute the exact fee for (client or business owner only)',
  })
  @ApiResponse({
    status: 200,
    description: 'Cancellation fee retrieved successfully',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        cancellationFee: { type: 'number', nullable: true, example: 3000 },
        cancellationFeePercent: { type: 'number', example: 30 },
        currency: { type: 'string', example: 'XAF' },
        country: { type: 'string', example: 'GA' },
        message: {
          type: 'string',
          example: 'Cancellation fee retrieved successfully',
        },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description:
      'Cancellation fee configuration not found for the specified country',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: false },
        error: {
          type: 'string',
          example: 'Cancellation fee configuration not found for country GA',
        },
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid country code provided',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: false },
        error: { type: 'string', example: 'Country code is required' },
      },
    },
  })
  async getCancellationFee(
    @Query('country') country: string,
    @Query('orderId') orderId?: string
  ) {
    try {
      if (!country && !orderId) {
        throw new HttpException(
          'Country code is required',
          HttpStatus.BAD_REQUEST
        );
      }

      if (orderId) {
        const preview = await this.ordersService.getCancellationPreview(orderId);
        return {
          success: true,
          cancellationFee: preview.cancellationFee,
          cancellationFeePercent: preview.cancellationFeePercent ?? 0,
          merchantShare: preview.merchantShare,
          platformShare: preview.platformShare,
          refundAmount: preview.refundAmount,
          currency: preview.refundCurrency,
          country,
          message: 'Cancellation fee retrieved successfully',
        };
      }

      const config = await this.configurationsService.getConfigurationByKey(
        'cancellation_fee_percent',
        country
      );
      if (!config || config.number_value == null) {
        this.logger.error(
          `cancellation_fee_config_missing key=cancellation_fee_percent country=${country}`
        );
        throw new HttpException(
          `Cancellation fee percent configuration not found for country ${country}`,
          HttpStatus.NOT_FOUND
        );
      }

      const currencyMap: Record<string, string> = {
        GA: 'XAF',
        CM: 'XAF',
        CA: 'CAD',
        US: 'USD',
      };

      return {
        success: true,
        cancellationFee: null,
        cancellationFeePercent: Number(config.number_value),
        currency: currencyMap[country] || 'XAF',
        country,
        message: 'Cancellation fee percent retrieved successfully',
      };
    } catch (error: any) {
      if (error instanceof HttpException) {
        throw error;
      }

      const errorMessage = error.message || 'Internal server error';
      let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;

      if (errorMessage.includes('not found')) {
        statusCode = HttpStatus.NOT_FOUND;
      } else if (errorMessage.includes('required')) {
        statusCode = HttpStatus.BAD_REQUEST;
      }

      throw new HttpException(
        {
          success: false,
          error: errorMessage,
        },
        statusCode
      );
    }
  }

  @Get(':id')
  async getOrderById(@Param('id') orderId: string) {
    try {
      const order = await this.ordersService.getOrderById(
        requireUuid(orderId, 'id')
      );
      return {
        success: true,
        order,
        message: 'Order retrieved successfully',
      };
    } catch (error: any) {
      if (error instanceof HttpException) {
        throw error;
      }

      const errorMessage = error.message || 'Internal server error';
      let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;

      if (errorMessage.includes('Order not found')) {
        statusCode = HttpStatus.NOT_FOUND;
      } else if (
        errorMessage.includes('Unauthorized') ||
        errorMessage.includes('access')
      ) {
        statusCode = HttpStatus.FORBIDDEN;
      }

      throw new HttpException(
        {
          success: false,
          error: errorMessage,
        },
        statusCode
      );
    }
  }

  @Post(':id/reorder')
  @ApiOperation({
    summary: 'Rebuild cart payload from a completed order (client only)',
    description:
      'Returns current-price cart lines and navigation hint for one-tap reorder. Does not create an order.',
  })
  @ApiParam({ name: 'id', description: 'Order UUID', type: String })
  @ApiResponse({
    status: 200,
    description: 'Reorder cart payload',
    type: ReorderOrderResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Order is not in a completed terminal success status',
  })
  @ApiResponse({ status: 403, description: 'Not authorized for this order' })
  @ApiResponse({ status: 404, description: 'Order not found' })
  @ApiQuery({
    name: 'food_only',
    required: false,
    description: 'When true, only cooked-food lines are returned',
  })
  async reorderOrder(
    @Param('id') orderId: string,
    @Query('food_only') foodOnly?: string
  ) {
    return this.orderReorderService.reorder(orderId, foodOnly === 'true');
  }

  @Post(':id/retry-payment')
  @ApiOperation({
    summary: 'Retry order payment (client only)',
    description:
      'Re-initiates payment for a pending_payment pay-now order, or for a confirmed pay-after-confirm MoMo order awaiting client payment. ' +
      'Pay-after-confirm (#545): checks the previous request with the provider first; resends to the same phone only after 90 s, ' +
      'or immediately to a changed (validated) phone; at most 5 new requests per order per 10 min. ' +
      'Send an Idempotency-Key per user tap: the same key within 10 min returns the original result and sends nothing. ' +
      'Stripe (credit_card) returns a Checkout URL or PaymentIntent client secret when stripe_payment_method is payment_sheet.',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    description: 'UUID per user tap / phone value (1-128 chars of A-Z a-z 0-9 . _ : -).',
  })
  @ApiBody({ required: false, type: RetryOrderPaymentDto })
  @ApiResponse({
    status: 200,
    description:
      'Pay-after MoMo: { success, payment_rail, result: sent|resent|already_pending|paid|wallet, message, phone_masked, superseded_transaction_id, payment_transaction, prompt_expires_at, retry_after_seconds?, idempotent_replay?, pay_by }',
  })
  @ApiResponse({
    status: 400,
    description:
      'INVALID_MOMO_PHONE, INVALID_IDEMPOTENCY_KEY, ORDER_NOT_CONFIRMED, PROVIDER_REJECTED, or invalid order state',
  })
  @ApiResponse({ status: 403, description: 'Not authorized for this order' })
  @ApiResponse({
    status: 409,
    description: 'PAYMENT_STATE_UNCERTAIN (try again in a minute) or ORDER_NOT_PAYABLE',
  })
  @ApiResponse({ status: 429, description: 'RETRY_RATE_LIMITED' })
  async retryOrderPayment(
    @Param('id') orderId: string,
    @Body(new ValidationPipe({ transform: true })) body?: RetryOrderPaymentDto,
    @Headers('idempotency-key') idempotencyKeyHeader?: string
  ) {
    return this.ordersService.retryOrderPayment(orderId, {
      stripePaymentMethod: body?.stripe_payment_method,
      phoneNumber: body?.phone_number,
      savePhone: body?.save_phone === true,
      idempotencyKey: idempotencyKeyHeader?.trim() || body?.idempotency_key,
    });
  }

  @Post(':id/retry-deposit-payment')
  @ApiOperation({
    summary: 'Retry deposit payment (client only)',
    description:
      'Re-initiates deposit payment for a pending_payment order with pending deposit. Only allowed for MoMo pay-at-delivery/pay-at-pickup orders where the deposit has not been paid. If the prior MoMo transaction already succeeded, replays deposit finalize. Returns 409 if a prior deposit payment is still pending or processing (client should wait).',
  })
  @ApiParam({ name: 'id', description: 'Order ID', type: String })
  @ApiBody({
    required: false,
    type: RetryDepositPaymentDto,
  })
  @ApiResponse({
    status: 200,
    description: 'Deposit payment retry initiated, already paid, or finalize replayed',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        message: { type: 'string' },
        current_status: { type: 'string' },
        deposit_status: { type: 'string' },
        deposit_amount: { type: 'number' },
        amount_due: { type: 'number' },
        payment_transaction: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            transaction_id: { type: 'string' },
            message: { type: 'string' },
            mode: { type: 'string', enum: ['mobile_money'] },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 409,
    description:
      'Prior deposit payment still pending at provider (client should poll existing transaction). Code: DEPOSIT_PAYMENT_PENDING',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: false },
        message: {
          type: 'string',
          example: 'Prior deposit payment still pending; please wait',
        },
        code: {
          type: 'string',
          enum: ['DEPOSIT_PAYMENT_PENDING'],
        },
        existing_transaction_id: { type: 'string', format: 'uuid' },
        deposit_status: { type: 'string', example: 'pending' },
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid order state or not a deposit order',
  })
  @ApiResponse({ status: 403, description: 'Not authorized for this order' })
  async retryDepositPayment(
    @Param('id') orderId: string,
    @Body() body?: RetryDepositPaymentDto
  ) {
    return this.ordersService.retryDepositPayment(
      orderId,
      body?.phone_number
    );
  }

  @Post('drop_order')
  async dropOrder(@Body() request: OrderStatusChangeRequest) {
    return this.ordersService.dropOrder(request);
  }

  @Post(':id/pickup-delay')
  @ApiOperation({
    summary: 'Agent requests a one-time pickup deadline extension',
  })
  @ApiParam({ name: 'id', description: 'Order ID' })
  @ApiResponse({ status: 200, description: 'Pickup deadline extended' })
  @ApiResponse({ status: 400, description: 'Extension unavailable' })
  async requestPickupDelay(@Param('id') orderId: string) {
    return this.ordersService.requestPickupDelay(orderId);
  }

  @Post(':id/designated-confirm')
  @ApiOperation({ summary: 'Designated agent first: "Still on it" for an upcoming order' })
  async confirmDesignated(@Param('id') orderId: string) {
    return this.ordersService.confirmDesignated(orderId);
  }

  @Post(':id/designated-dismiss')
  @ApiOperation({
    summary:
      'Hide a future designated offer from the agent home and hub without declining it (reminder push can still be accepted)',
  })
  @ApiParam({ name: 'id', description: 'Order ID' })
  @ApiResponse({ status: 200, description: 'Offer hidden from dashboard lists' })
  @ApiResponse({ status: 409, description: 'No open designated offer to hide' })
  async dismissDesignated(@Param('id') orderId: string) {
    return this.ordersService.dismissDesignatedOffer(orderId);
  }

  @Post(':id/designated-release')
  @ApiOperation({
    summary:
      '"Can\'t make it": free before the 2 h cutoff (re-offered to the other designated agents), a strike after it',
  })
  async releaseDesignated(@Param('id') orderId: string, @Body() body: { reason?: string }) {
    return this.ordersService.releaseDesignated(orderId, body?.reason);
  }

  @Post(':id/dedicated-release')
  @ApiOperation({
    summary:
      "#594 AC-A6b: an auto-assigned dedicated agent releases the order (\"Can't take this\") inside the release window; no strike, dispatch restarts without them",
  })
  @ApiParam({ name: 'id', description: 'Order ID' })
  @ApiBody({
    required: false,
    schema: {
      type: 'object',
      properties: {
        reason: { type: 'string', enum: [...OFFER_DECLINE_REASONS] },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Released; dispatch restarted without this agent' })
  @ApiResponse({ status: 400, description: 'INVALID_DECLINE_REASON' })
  @ApiResponse({ status: 404, description: 'DEDICATED_RELEASE_UNAVAILABLE (unknown order)' })
  @ApiResponse({
    status: 409,
    description:
      'DEDICATED_RELEASE_NOT_ASSIGNED, DEDICATED_RELEASE_NOT_AUTO_ASSIGNED, DEDICATED_RELEASE_WINDOW_CLOSED or DEDICATED_RELEASE_LOST (could not finish and another agent took the order). The flag being off does not block a release. Body: { error, code, reason, message } with message in the agent\'s language',
  })
  @ApiResponse({ status: 500, description: 'DEDICATED_RELEASE_FAILED (nothing changed; retry)' })
  async releaseDedicatedAutoAssignment(
    @Param('id') orderId: string,
    @Body() body: { reason?: string } = {}
  ) {
    return this.ordersService.releaseDedicatedAutoAssignment(orderId, body?.reason);
  }

  @Post(':id/report-pickup-issue')
  @ApiOperation({
    summary: 'Agent reports a pickup issue and releases the order',
  })
  @ApiParam({ name: 'id', description: 'Order ID' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        reason: {
          type: 'string',
          description: 'Issue reason (vehicle_breakdown, emergency, etc.)',
        },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Order released for reassignment' })
  async reportPickupIssue(
    @Param('id') orderId: string,
    @Body() body: { reason?: string }
  ) {
    return this.ordersService.reportPickupIssue(orderId, body?.reason || '');
  }

  @Post(':id/pickup-not-ready')
  @ApiOperation({
    summary: 'Business pauses pickup SLA because order is not ready',
  })
  @ApiParam({ name: 'id', description: 'Order ID' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        extraMinutes: {
          type: 'number',
          description: 'Optional extra minutes added to remaining SLA',
        },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Pickup monitoring paused' })
  async markPickupNotReady(
    @Param('id') orderId: string,
    @Body() body?: { extraMinutes?: number }
  ) {
    return this.ordersService.markPickupNotReady(orderId, body?.extraMinutes);
  }

  @Post(':id/pickup-pause')
  @ApiOperation({ summary: 'Support/admin pause pickup monitoring' })
  @ApiParam({ name: 'id', description: 'Order ID' })
  @ApiResponse({ status: 200, description: 'Paused' })
  async pausePickupMonitoring(
    @Param('id') orderId: string,
    @Body() body?: { reason?: 'support_hold' | 'merchant_delay' }
  ) {
    return this.ordersService.pausePickupMonitoring(
      orderId,
      body?.reason || 'support_hold'
    );
  }

  @Post(':id/pickup-resume')
  @ApiOperation({
    summary: 'Resume pickup monitoring (business after merchant delay, or support)',
  })
  @ApiParam({ name: 'id', description: 'Order ID' })
  @ApiResponse({ status: 200, description: 'Resumed' })
  async resumePickupMonitoring(@Param('id') orderId: string) {
    return this.ordersService.resumePickupMonitoring(orderId);
  }

  @Get(':id/events')
  @ApiOperation({ summary: 'List operational timeline events for an order' })
  @ApiParam({ name: 'id', description: 'Order ID' })
  @ApiResponse({ status: 200, description: 'Order events' })
  async getOrderEvents(@Param('id') orderId: string) {
    return this.ordersService.getOrderEvents(orderId);
  }

  @Post('claim_order')
  async claimOrder(
    @Body() request: GetOrderRequest,
    @Headers(RENDASUA_PLATFORM_HEADER) platform?: string,
    @ReqContext() reqCtx?: RequestContext
  ) {
    return this.ordersService.claimOrder(request, platform);
  }

  @Post('claim_order_with_topup')
  @ApiOperation({
    summary: 'Claim order with topup payment',
    description:
      "Claims an order by initiating a mobile payment for the required hold amount. Optionally accepts a phone_number parameter to override the user's default phone number for payment.",
  })
  @ApiBody({
    description: 'Request body for claiming order with topup payment',
    schema: {
      type: 'object',
      required: ['orderId'],
      properties: {
        orderId: {
          type: 'string',
          description: 'The ID of the order to claim',
          example: '123e4567-e89b-12d3-a456-426614174000',
        },
        phone_number: {
          type: 'string',
          description:
            "Optional phone number to use for payment. If not provided, uses the user's default phone number.",
          example: '+241123456789',
        },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Order claimed with topup payment initiated successfully',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        order: { type: 'object' },
        paymentTransaction: {
          type: 'object',
          properties: {
            id: { type: 'string', description: 'Local claim payment id' },
            transactionId: { type: 'string' },
            success: { type: 'boolean' },
          },
        },
        holdAmount: { type: 'number' },
        phoneNumber: {
          type: 'string',
          description: 'Phone number used for payment',
          example: '+241123456789',
        },
        message: {
          type: 'string',
          example: 'Order claimed with topup payment initiated successfully',
        },
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: 'Bad request - Invalid data or payment initiation failed',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: false },
        message: { type: 'string', example: 'Failed to initiate payment' },
        error: { type: 'string', example: 'PAYMENT_INITIATION_FAILED' },
      },
    },
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden - Insufficient permissions or balance',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: false },
        message: {
          type: 'string',
          example: 'Only agent users can claim orders',
        },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: 'Order not found',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: false },
        message: { type: 'string', example: 'Order not found' },
      },
    },
  })
  async claimOrderWithTopup(
    @Body() request: GetOrderRequest,
    @Headers(RENDASUA_PLATFORM_HEADER) platform?: string,
    @ReqContext() reqCtx?: RequestContext
  ) {
    return this.ordersService.claimOrderWithTopup(request, platform);
  }

  @Get('offers/pending')
  @ApiOperation({
    summary: 'Get the current user\'s pending delivery offer (any persona)',
    description:
      'Returns the most recent active delivery offer for the authenticated user, independent of the active persona, so the app can surface a pending offer on open. Returns active=false when there is none or the user has no agent profile.',
  })
  @ApiResponse({
    status: 200,
    description: 'Pending offer details (or active=false)',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        active: { type: 'boolean' },
        offer: { type: 'object', nullable: true },
      },
    },
  })
  async getPendingOffer() {
    return this.ordersService.getPendingOffer();
  }

  @Get(':orderId/offer')
  @ApiOperation({
    summary: 'Get the active delivery offer for the authenticated agent',
    description:
      'Returns the full-screen delivery offer payload (pickup, drop-off area, distance, estimated earnings, ETA, countdown expiry) and whether the offer is still active. Re-validated server-side.',
  })
  @ApiParam({ name: 'orderId', type: String })
  @ApiResponse({
    status: 200,
    description: 'Offer details',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        active: { type: 'boolean' },
        offer: { type: 'object', nullable: true },
      },
    },
  })
  @ApiResponse({ status: 403, description: 'Only agents can view offers' })
  async getOrderOffer(@Param('orderId') orderId: string) {
    return this.ordersService.getOrderOffer(orderId);
  }

  @Post('offer/accept')
  @ApiOperation({
    summary: 'Accept a delivery offer (atomic claim)',
    description:
      'Accepts an active delivery offer. Requires a non-expired offer, then atomically claims the order using the same funds/hold logic as the open-orders list. The first agent to accept wins; others receive 409 ALREADY_ASSIGNED.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['orderId'],
      properties: {
        orderId: { type: 'string', format: 'uuid' },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Offer accepted and order assigned' })
  @ApiResponse({
    status: 409,
    description:
      'Offer expired (OFFER_EXPIRED) or order already assigned (ALREADY_ASSIGNED)',
  })
  @ApiResponse({
    status: 403,
    description: 'Insufficient balance or permissions',
  })
  async acceptOrderOffer(
    @Body() request: GetOrderRequest,
    @Headers(RENDASUA_PLATFORM_HEADER) platform?: string,
    @ReqContext() reqCtx?: RequestContext
  ) {
    return this.ordersService.acceptOrderOffer(request, platform);
  }

  @Post('offer/decline')
  @ApiOperation({
    summary: 'Decline a delivery offer',
    description:
      'Marks the authenticated agent\'s delivery offer as declined. The order remains available in the open-orders list.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['orderId'],
      properties: {
        orderId: { type: 'string', format: 'uuid' },
        reason: {
          type: 'string',
          enum: [...OFFER_DECLINE_REASONS],
          description: 'Optional (#594). Recorded on dedicated offers.',
        },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Offer declined' })
  @ApiResponse({ status: 400, description: 'Unknown decline reason (INVALID_DECLINE_REASON)' })
  @ApiResponse({ status: 403, description: 'Only agents can decline offers' })
  async declineOrderOffer(@Body() request: DeclineOrderOfferRequest) {
    return this.ordersService.declineOrderOffer(request);
  }

  @Post('cancel-claim-request')
  @ApiOperation({
    summary: 'Cancel pending claim request',
    description:
      'Cancels an in-flight claim_order top-up payment request for the authenticated agent and order.',
  })
  @ApiBody({
    description: 'Order claim cancellation request',
    schema: {
      type: 'object',
      required: ['orderId'],
      properties: {
        orderId: {
          type: 'string',
          description: 'The ID of the order whose pending claim should be cancelled',
          example: '123e4567-e89b-12d3-a456-426614174000',
        },
      },
    },
  })
  async cancelClaimRequest(@Body() request: GetOrderRequest) {
    return this.ordersService.cancelClaimRequest(request);
  }

  @Get('item/:itemId/deliveryFee')
  @ApiOperation({ summary: 'Get estimated delivery fee for an item' })
  @ApiQuery({
    name: 'addressId',
    required: false,
    type: String,
    description:
      'Address ID to calculate delivery fee to (uses primary address if not provided)',
  })
  @ApiQuery({
    name: 'requiresFastDelivery',
    required: false,
    type: Boolean,
    description:
      'Whether fast delivery is required (affects delivery fee calculation)',
  })
  @ApiQuery({
    name: 'subtotal',
    required: false,
    type: Number,
    description:
      'Checkout group subtotal used for the free-delivery commission check',
  })
  @ApiResponse({
    status: 200,
    description:
      'Delivery fee calculated successfully. When isFirstOrderClient is true, deliveryFee is the payable total after halving the base component only; use baseDeliveryFeeBeforeDiscount + perKmDeliveryFee for the non-promo total (e.g. second business on checkout).',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        deliveryFee: { type: 'number', example: 1500 },
        isFirstOrderClient: {
          type: 'boolean',
          description: 'True when the client has no existing orders (any status)',
        },
        baseDeliveryFeeBeforeDiscount: {
          type: 'number',
          description: 'Base component before first-order promo',
        },
        firstOrderBaseDeliveryDiscountAmount: {
          type: 'number',
          description: 'Amount taken off the base when promo applies (half of base)',
        },
        baseDeliveryFee: {
          type: 'number',
          description: 'Base component charged after promo',
        },
        perKmDeliveryFee: { type: 'number', example: 400 },
        distance: { type: 'number', example: 5.2 },
        method: {
          type: 'string',
          enum: ['distance_based', 'flat_fee'],
          example: 'distance_based',
        },
        currency: { type: 'string', example: 'XAF' },
        message: {
          type: 'string',
          example: 'Delivery fee calculated successfully',
        },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: 'Item not found',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: false },
        error: { type: 'string', example: 'Item not found' },
      },
    },
  })
  @ApiResponse({
    status: 403,
    description: 'Unauthorized access',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: false },
        error: { type: 'string', example: 'Unauthorized to access this item' },
      },
    },
  })
  async getItemDeliveryFee(
    @Param('itemId') itemId: string,
    @Query('addressId') addressId?: string,
    @Query('requiresFastDelivery') requiresFastDelivery?: boolean,
    @Query('subtotal') subtotal?: string
  ) {
    try {
      const priced = await this.ordersService.calculateItemDeliveryFee(
        itemId,
        addressId,
        requiresFastDelivery || false
      );
      const requestedSubtotal = Number(subtotal);
      const commissionSubtotal =
        Number.isFinite(requestedSubtotal) && requestedSubtotal > 0
          ? requestedSubtotal
          : priced.itemSubtotal ?? 0;
      const deliveryFeeInfo = await this.ordersService.applyDeliveryWaiver(
        priced,
        priced.businessId,
        commissionSubtotal
      );

      return {
        success: true,
        deliveryFee: deliveryFeeInfo.deliveryFee,
        deliveryFeeWaived: deliveryFeeInfo.deliveryFeeWaived === true,
        deliveryFeeBeforeWaiver: deliveryFeeInfo.deliveryFeeBeforeWaiver ?? null,
        isFirstOrderClient: deliveryFeeInfo.isFirstOrderClient,
        baseDeliveryFeeBeforeDiscount:
          deliveryFeeInfo.baseDeliveryFeeBeforeDiscount,
        firstOrderBaseDeliveryDiscountAmount:
          deliveryFeeInfo.firstOrderBaseDeliveryDiscountAmount,
        baseDeliveryFee: deliveryFeeInfo.baseDeliveryFee,
        perKmDeliveryFee: deliveryFeeInfo.perKmDeliveryFee,
        distance: deliveryFeeInfo.distance,
        method: deliveryFeeInfo.method,
        currency: deliveryFeeInfo.currency,
        message: 'Delivery fee calculated successfully',
      };
    } catch (error: any) {
      if (error instanceof HttpException) {
        throw error;
      }

      const errorMessage = error.message || 'Internal server error';
      let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;

      if (errorMessage.includes('Item not found')) {
        statusCode = HttpStatus.NOT_FOUND;
      } else if (
        errorMessage.includes('Unauthorized') ||
        errorMessage.includes('access')
      ) {
        statusCode = HttpStatus.FORBIDDEN;
      }

      throw new HttpException(
        {
          success: false,
          error: errorMessage,
        },
        statusCode
      );
    }
  }

  @Get(':orderId/messages')
  @ApiOperation({ summary: 'Get all messages for a specific order' })
  @ApiParam({ name: 'orderId', description: 'Order UUID', type: String })
  @ApiResponse({
    status: 200,
    description: 'Messages retrieved successfully. Each message includes sender_persona and an optional mention object.',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        messages: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', format: 'uuid' },
              user_id: { type: 'string', format: 'uuid' },
              entity_type: { type: 'string' },
              entity_id: { type: 'string', format: 'uuid' },
              message: { type: 'string' },
              created_at: { type: 'string', format: 'date-time' },
              updated_at: { type: 'string', format: 'date-time' },
              sender_persona: { type: 'string', enum: ['client', 'agent', 'business'] },
              mention: {
                type: 'object',
                nullable: true,
                properties: {
                  mentionedUserId: { type: 'string', format: 'uuid' },
                  persona: { type: 'string', enum: ['client', 'agent', 'business'] },
                  displayName: { type: 'string' },
                  textOffset: { type: 'integer', nullable: true },
                  textLength: { type: 'integer', nullable: true },
                },
              },
              user: {
                type: 'object',
                properties: {
                  id: { type: 'string', format: 'uuid' },
                  email: { type: 'string' },
                  first_name: { type: 'string' },
                  last_name: { type: 'string' },
                },
              },
            },
          },
        },
      },
    },
  })
  @ApiResponse({ status: 404, description: 'Order not found' })
  @ApiResponse({ status: 403, description: 'Unauthorized to access messages for this order' })
  async getOrderMessages(@Param('orderId') orderId: string) {
    try {
      const messages = await this.messagingService.getOrderMessages(orderId);
      return { success: true, messages };
    } catch (error: any) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        { success: false, error: error.message || 'Internal server error' },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  @Post(':orderId/messages')
  @ApiOperation({ summary: 'Create a new message for a specific order' })
  @ApiParam({ name: 'orderId', description: 'Order UUID', type: String })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        message: { type: 'string', description: 'The message content' },
        mentionedUserId: {
          type: 'string',
          format: 'uuid',
          description: 'Optional user ID to @mention (must be an order participant)',
          nullable: true,
        },
      },
      required: ['message'],
    },
  })
  @ApiResponse({
    status: 201,
    description: 'Message created successfully. Includes sender_persona and mention when applicable.',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        message: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid' },
            user_id: { type: 'string', format: 'uuid' },
            entity_type: { type: 'string' },
            entity_id: { type: 'string', format: 'uuid' },
            message: { type: 'string' },
            sender_persona: { type: 'string', enum: ['client', 'agent', 'business'] },
            mention: {
              type: 'object',
              nullable: true,
              properties: {
                mentionedUserId: { type: 'string', format: 'uuid' },
                persona: { type: 'string' },
                displayName: { type: 'string' },
              },
            },
            created_at: { type: 'string', format: 'date-time' },
            updated_at: { type: 'string', format: 'date-time' },
          },
        },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Bad request — empty message or invalid mention' })
  @ApiResponse({ status: 404, description: 'Order not found' })
  @ApiResponse({ status: 403, description: 'Unauthorized to post messages for this order' })
  async createOrderMessage(
    @Param('orderId') orderId: string,
    @Body() body: { message: string; mentionedUserId?: string }
  ) {
    try {
      const createdMessage = await this.messagingService.createOrderMessage(
        orderId,
        body.message,
        body.mentionedUserId
      );
      return { success: true, message: createdMessage };
    } catch (error: any) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        { success: false, error: error.message || 'Internal server error' },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  @Get(':orderId/mentionable-participants')
  @ApiOperation({
    summary: 'Get participants the current user is allowed to @mention in this order. Requires the same access as reading messages.',
    description:
      'Returns the subset of order participants that the authenticated user may mention, filtered by the allowed-mention map (client→agent/business, business→client/agent, agent→client/business). Self is always excluded. Requires the same access as reading messages.',
  })
  @ApiParam({ name: 'orderId', description: 'Order UUID', type: String })
  @ApiResponse({
    status: 200,
    description: 'Mentionable participants list',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        participants: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              userId: { type: 'string', format: 'uuid' },
              persona: { type: 'string', enum: ['client', 'agent', 'business'] },
              displayName: { type: 'string' },
            },
          },
        },
      },
    },
  })
  @ApiResponse({ status: 404, description: 'Order not found' })
  @ApiResponse({ status: 403, description: 'Unauthorized' })
  async getMentionableParticipants(@Param('orderId') orderId: string) {
    try {
      const participants =
        await this.messagingService.getMentionableParticipants(orderId);
      return { success: true, participants };
    } catch (error: any) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        { success: false, error: error.message || 'Internal server error' },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  @Get(':orderId/messages/quick-templates')
  @ApiOperation({
    summary: 'List quick message templates available to the current user for this order',
  })
  @ApiParam({ name: 'orderId', description: 'Order UUID', type: String })
  @ApiResponse({ status: 200, description: 'Eligible quick message templates' })
  @ApiResponse({ status: 403, description: 'Unauthorized' })
  @ApiResponse({ status: 404, description: 'Order not found' })
  async getQuickMessageTemplates(@Param('orderId') orderId: string) {
    try {
      const templates =
        await this.quickMessageService.listEligibleTemplates(orderId);
      return { success: true, templates };
    } catch (error: any) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        { success: false, error: error.message || 'Internal server error' },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  @Post(':orderId/messages/quick')
  @ApiOperation({
    summary: 'Send a structured quick message in order chat',
    description:
      'Creates an immutable QUICK_MESSAGE with mentions/recipients from the catalog template. Gated by sender persona and order status.',
  })
  @ApiParam({ name: 'orderId', description: 'Order UUID', type: String })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['templateId'],
      properties: {
        templateId: {
          type: 'string',
          description: 'Catalog template id (e.g. agent_arrived)',
        },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Quick message sent' })
  @ApiResponse({ status: 400, description: 'Invalid template or order state' })
  @ApiResponse({ status: 403, description: 'Unauthorized' })
  @ApiResponse({ status: 429, description: 'Rate limited' })
  async sendQuickMessage(
    @Param('orderId') orderId: string,
    @Body() body: { templateId: string }
  ) {
    try {
      const message = await this.quickMessageService.sendQuickMessage(
        orderId,
        body?.templateId
      );
      return { success: true, message };
    } catch (error: any) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        { success: false, error: error.message || 'Internal server error' },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  @Post(':orderId/messages/delivery-pin')
  @ApiOperation({
    summary: 'Share delivery PIN via order chat',
    description:
      'Client-only. Creates a structured DELIVERY_PIN message that mentions the assigned agent and sends a targeted push notification. Store pickup orders are rejected.',
  })
  @ApiParam({ name: 'orderId', description: 'Order UUID', type: String })
  @ApiResponse({ status: 201, description: 'PIN shared successfully' })
  @ApiResponse({
    status: 400,
    description: 'No recipient or invalid order status',
  })
  @ApiResponse({ status: 403, description: 'Unauthorized' })
  @ApiResponse({ status: 404, description: 'PIN not available' })
  async shareDeliveryPin(@Param('orderId') orderId: string) {
    try {
      const message = await this.deliveryPinShareService.shareDeliveryPin(orderId);
      return { success: true, message };
    } catch (error: any) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        { success: false, error: error.message || 'Internal server error' },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  @Get(':orderId/messages/active-delivery-pin')
  @ApiOperation({
    summary:
      'Get the latest active delivery PIN shared in order chat (assigned agent)',
    description:
      'The assigned agent receives the PIN for out-for-delivery orders. Other personas are rejected.',
  })
  @ApiParam({ name: 'orderId', description: 'Order UUID', type: String })
  @ApiResponse({ status: 200, description: 'Active PIN or null' })
  @ApiResponse({ status: 403, description: 'Assigned agent only' })
  async getActiveDeliveryPin(@Param('orderId') orderId: string) {
    try {
      const active =
        await this.deliveryPinShareService.getActiveDeliveryPinForCurrentUser(
          orderId
        );
      return { success: true, activePin: active };
    } catch (error: any) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        { success: false, error: error.message || 'Internal server error' },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  @Post(':orderId/messages/read')
  @ApiOperation({
    summary: 'Mark messages as read up to a given message',
    description:
      'Bulk-upserts read receipts for all messages in the order thread up to and including lastReadMessageId for the current user. Uses ON CONFLICT DO NOTHING — safe to call repeatedly (idempotent).',
  })
  @ApiParam({ name: 'orderId', description: 'Order UUID', type: String })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        lastReadMessageId: {
          type: 'string',
          format: 'uuid',
          description: 'ID of the last message the user has seen',
        },
      },
      required: ['lastReadMessageId'],
    },
  })
  @ApiResponse({ status: 200, description: 'Read receipts recorded' })
  @ApiResponse({ status: 404, description: 'Order or message not found' })
  @ApiResponse({ status: 403, description: 'Unauthorized' })
  async markMessagesRead(
    @Param('orderId') orderId: string,
    @Body() body: { lastReadMessageId: string }
  ) {
    try {
      await this.messagingService.markMessagesRead(
        orderId,
        body.lastReadMessageId
      );
      return { success: true };
    } catch (error: any) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        { success: false, error: error.message || 'Internal server error' },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  // -------------------------------------------------------------------------
  // Carrier Shipping Endpoints
  // -------------------------------------------------------------------------

  @Post(':id/mark-shipped')
  @ApiOperation({
    summary: 'Mark order as shipped (business only)',
    description:
      'For shipping orders in confirmed or awaiting_shipment status, mark as shipped with optional tracking number. Updates status to shipped and triggers client notification.',
  })
  @ApiParam({ name: 'id', description: 'Order UUID', type: String })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        tracking_number: {
          type: 'string',
          description: 'Tracking number from carrier (optional but recommended)',
        },
        carrier: {
          type: 'string',
          description: 'Carrier name (e.g., DHL, FedEx, local courier)',
        },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Order marked as shipped' })
  @ApiResponse({ status: 400, description: 'Invalid order state or not a shipping order' })
  @ApiResponse({ status: 403, description: 'Not authorized (business only)' })
  async markOrderAsShipped(
    @Param('id') orderId: string,
    @Body() body: { tracking_number?: string; carrier?: string }
  ) {
    return this.ordersService.markOrderAsShipped(
      orderId,
      body?.tracking_number,
      body?.carrier
    );
  }

  @Patch(':id/tracking')
  @ApiOperation({
    summary: 'Update tracking information (business only)',
    description:
      'Update tracking number and/or carrier for a shipped order. Allows correcting or adding tracking info after marking as shipped.',
  })
  @ApiParam({ name: 'id', description: 'Order UUID', type: String })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        tracking_number: {
          type: 'string',
          description: 'Updated tracking number',
        },
        carrier: {
          type: 'string',
          description: 'Updated carrier name',
        },
      },
      required: ['tracking_number'],
    },
  })
  @ApiResponse({ status: 200, description: 'Tracking information updated' })
  @ApiResponse({ status: 400, description: 'Invalid order state' })
  @ApiResponse({ status: 403, description: 'Not authorized (business only)' })
  async updateTrackingNumber(
    @Param('id') orderId: string,
    @Body() body: { tracking_number: string; carrier?: string }
  ) {
    return this.ordersService.updateTrackingNumber(
      orderId,
      body.tracking_number,
      body?.carrier
    );
  }

  private withRequestMetaCapi(
    orderData: CreateOrderRequest,
    req?: { ip?: string; headers?: Record<string, unknown> },
    platform?: string
  ): CreateOrderRequest {
    const ua = req?.headers?.['user-agent'];
    return {
      ...orderData,
      clientIpAddress: typeof req?.ip === 'string' ? req.ip : undefined,
      clientUserAgent: typeof ua === 'string' ? ua : undefined,
      metaActionSource: resolveMetaActionSource(platform),
    };
  }
}

