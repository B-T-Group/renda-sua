import {
  Body,
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../auth/auth.guard';
import { ReqContext } from '../auth/req-context.decorator';
import type { RequestContext } from '../auth/request-context';
import { HasuraUserService } from '../hasura/hasura-user.service';
import { isActivePersona } from '../users/persona.util';
import type { ReturnActor } from './failed-delivery-returns.service';
import { FailedDeliveryReturnsService } from './failed-delivery-returns.service';

/**
 * The item coming back after a failed delivery: the agent hands it over, the seller
 * accepts (or disputes). Who may do what is decided in the service.
 */
@ApiTags('Failed Deliveries')
@Controller('failed-delivery-returns')
@UseGuards(AuthGuard)
@ApiBearerAuth()
export class FailedDeliveryReturnsController {
  constructor(
    private readonly returns: FailedDeliveryReturnsService,
    private readonly hasuraUserService: HasuraUserService
  ) {}

  @Get('order/:orderId')
  @ApiOperation({
    summary:
      'The return for an order (agent or seller); return is null if none',
  })
  async get(
    @ReqContext() ctx: RequestContext,
    @Param('orderId', new ParseUUIDPipe()) orderId: string
  ) {
    return {
      success: true,
      ...(await this.returns.getForOrder(orderId, await this.actor(ctx))),
    };
  }

  @Post('order/:orderId/handover')
  @ApiOperation({
    summary:
      'Agent: the item is back at the store, or dropped at a hub (destination + reference)',
  })
  async handover(
    @ReqContext() ctx: RequestContext,
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
    @Body()
    body: { destination?: 'store' | 'hub'; reference?: string; note?: string }
  ) {
    return {
      success: true,
      ...(await this.returns.handover(
        orderId,
        await this.actor(ctx),
        body ?? {}
      )),
    };
  }

  @Post('order/:orderId/accept')
  @ApiOperation({ summary: 'Seller: accept the returned item' })
  async accept(
    @ReqContext() ctx: RequestContext,
    @Param('orderId', new ParseUUIDPipe()) orderId: string
  ) {
    return {
      success: true,
      ...(await this.returns.accept(orderId, await this.actor(ctx))),
    };
  }

  @Post('order/:orderId/dispute')
  @ApiOperation({
    summary: 'Seller: the item is missing, damaged or not as expected',
  })
  async dispute(
    @ReqContext() ctx: RequestContext,
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
    @Body() body: { note?: string }
  ) {
    return {
      success: true,
      ...(await this.returns.dispute(
        orderId,
        await this.actor(ctx),
        body?.note ?? ''
      )),
    };
  }

  private async actor(ctx: RequestContext): Promise<ReturnActor> {
    const user = await this.hasuraUserService.getUser(ctx);
    if (isActivePersona(user, 'agent') && user.agent)
      return { kind: 'agent', userId: user.id };
    if (isActivePersona(user, 'business') && user.business) {
      return {
        kind: 'business',
        userId: user.id,
        businessId: user.business.id,
      };
    }
    throw new HttpException(
      'Only the agent or the seller can use this',
      HttpStatus.FORBIDDEN
    );
  }
}
