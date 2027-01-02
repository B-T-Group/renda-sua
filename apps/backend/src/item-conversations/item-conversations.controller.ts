import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AuthGuard } from '../auth/auth.guard';
import { Public } from '../auth/public.decorator';
import { ReqContext } from '../auth/req-context.decorator';
import type { RequestContext } from '../auth/request-context';
import { ItemConversationsService } from './item-conversations.service';
import type {
  CreateItemInquiryDto,
  RespondToItemInquiryDto,
  SendItemConversationMessageDto,
} from './item-conversations.types';

@ApiTags('item-conversations')
@Controller('item-conversations')
@UseGuards(AuthGuard)
export class ItemConversationsController {
  constructor(private readonly service: ItemConversationsService) {}

  @Public()
  @Get('item-meta/:inventoryId')
  @ApiOperation({
    summary: 'Get item availability confirmation timestamp and shop response time',
  })
  @ApiParam({ name: 'inventoryId', description: 'Business inventory ID' })
  @ApiResponse({ status: 200, description: 'Availability metadata' })
  async getItemMeta(
    @Param('inventoryId') inventoryId: string,
    @ReqContext() ctx?: RequestContext
  ) {
    return this.service.getItemMeta(inventoryId, ctx?.userId || undefined);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Ask a merchant about item availability' })
  @ApiResponse({ status: 201, description: 'Inquiry sent' })
  async createInquiry(
    @Body() dto: CreateItemInquiryDto,
    @ReqContext() ctx: RequestContext
  ) {
    return this.service.createInquiry(ctx.userId, dto);
  }

  @Get()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List item availability conversations for client or merchant' })
  @ApiQuery({ name: 'role', required: false, enum: ['client', 'merchant'] })
  @ApiQuery({ name: 'filter', required: false, enum: ['all', 'unread', 'available', 'needs_reply'] })
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiQuery({ name: 'offset', required: false })
  async listConversations(
    @ReqContext() ctx: RequestContext,
    @Query('role') role?: 'client' | 'merchant',
    @Query('filter') filter?: 'all' | 'unread' | 'available' | 'needs_reply',
    @Query('search') search?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string
  ) {
    return this.service.listConversations(ctx.userId, {
      role,
      filter,
      search,
      limit: limit ? Number(limit) : undefined,
      offset: offset ? Number(offset) : undefined,
    });
  }

  @Get('unread-count')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get unread item conversation counts for client and merchant' })
  async getUnreadCount(@ReqContext() ctx: RequestContext) {
    return this.service.getUnreadCount(ctx.userId);
  }

  @Get(':id')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get conversation detail, messages, and similar items if unavailable' })
  @ApiParam({ name: 'id', description: 'Conversation ID' })
  async getConversation(
    @Param('id') id: string,
    @ReqContext() ctx: RequestContext
  ) {
    return this.service.getConversation(ctx.userId, id);
  }

  @Post(':id/messages')
  @HttpCode(HttpStatus.CREATED)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Send a text message in an item conversation (masked server-side)' })
  @ApiParam({ name: 'id', description: 'Conversation ID' })
  async sendMessage(
    @Param('id') id: string,
    @Body() dto: SendItemConversationMessageDto,
    @ReqContext() ctx: RequestContext
  ) {
    return this.service.sendMessage(ctx.userId, id, dto.body);
  }

  @Post(':id/respond')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Merchant quick response: Available or Unavailable (+ optional out-of-stock)' })
  @ApiParam({ name: 'id', description: 'Conversation ID' })
  async respondToInquiry(
    @Param('id') id: string,
    @Body() dto: RespondToItemInquiryDto,
    @ReqContext() ctx: RequestContext
  ) {
    return this.service.respondToInquiry(ctx.userId, id, dto);
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Mark an item conversation as read' })
  @ApiParam({ name: 'id', description: 'Conversation ID' })
  async markRead(
    @Param('id') id: string,
    @ReqContext() ctx: RequestContext
  ) {
    await this.service.markRead(ctx.userId, id);
  }
}
