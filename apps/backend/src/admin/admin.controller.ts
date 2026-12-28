import {
  Body,
  Headers,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
  forwardRef,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { AdminAuthGuard } from './admin-auth.guard';
import { RequirePermissions, RequireRoles } from '../rbac/permissions.decorator';
import {
  PlatformPermissions,
  PlatformRoles,
} from '../rbac/platform-permissions';
import { GeoScopeService } from '../rbac/geo-scope.service';
import { ApplicationSetupService } from './application-setup.service';
import { CountryOnboardingService } from './country-onboarding.service';
import { CountryOnboardingWizardService } from './country-onboarding-wizard.service';
import { BusinessLocationTransferService } from '../business-items/business-location-transfer.service';
import { BusinessVerificationService } from '../business-verification/business-verification.service';
import type { CountryOnboardingConfigDto } from './dto/country-onboarding.dto';
import type { OnboardCountryRequestDto } from './dto/country-onboarding-wizard.dto';
import { RejectRentalListingDto } from './dto/rental-listing-moderation.dto';
import {
  MessageBusinessAboutItemDto,
  RejectSaleItemDto,
} from './dto/item-moderation.dto';
import { AdminMessageService } from './admin-message.service';
import { AdminReferralService } from './admin-referral.service';
import { AdminService } from './admin.service';
import { ApplyReferralDto } from './dto/apply-referral.dto';
import { ThreadsService } from '../threads/threads.service';
import { ApplicationSetupResponse } from './dto/application-setup.dto';
import type { DeliveryPricingInput } from './application-setup.service';
import { RentalListingModerationService } from './rental-listing-moderation.service';
import { ItemModerationService } from './item-moderation.service';
import { RentalListingAiReviewAdminService } from '../rental-listing-ai-review/rental-listing-ai-review-admin.service';
import { ItemAiReviewAdminService } from '../item-ai-review/item-ai-review-admin.service';
import {
  AiReviewFeedbackDto,
  AiReviewOverrideDto,
} from '../rental-listing-ai-review/dto/rental-listing-ai-review.dto';
import {
  AiReviewFeedbackDto as ItemAiReviewFeedbackDto,
  AiReviewOverrideDto as ItemAiReviewOverrideDto,
} from '../item-ai-review/dto/item-ai-review.dto';
import { AiImageCleanupService } from '../ai-image-cleanup/ai-image-cleanup.service';
import { RequestAiImageCleanupDto } from '../ai-image-cleanup/dto/request-ai-image-cleanup.dto';

interface RequestWithUser extends Request {
  user: any;
}

export interface AdminMessageRequest {
  entity_type: string;
  entity_id: string;
  message: string;
}

export interface AdminMessageResponse {
  success: boolean;
  message_id?: string;
  error?: string;
}

@ApiTags('admin')
@Controller('admin')
@UseGuards(AdminAuthGuard)
@ApiBearerAuth()
export class AdminController {
  constructor(
    private readonly adminMessageService: AdminMessageService,
    private readonly adminService: AdminService,
    private readonly adminReferralService: AdminReferralService,
    private readonly rentalListingModerationService: RentalListingModerationService,
    private readonly rentalListingAiReviewAdminService: RentalListingAiReviewAdminService,
    private readonly itemModerationService: ItemModerationService,
    private readonly itemAiReviewAdminService: ItemAiReviewAdminService,
    private readonly applicationSetupService: ApplicationSetupService,
    private readonly countryOnboardingService: CountryOnboardingService,
    private readonly countryOnboardingWizardService: CountryOnboardingWizardService,
    private readonly transferService: BusinessLocationTransferService,
    private readonly threadsService: ThreadsService,
    private readonly aiImageCleanupService: AiImageCleanupService,
    private readonly geo: GeoScopeService,
    @Inject(forwardRef(() => BusinessVerificationService))
    private readonly businessVerificationService: BusinessVerificationService
  ) {}

  @Post('message')
  @RequirePermissions(PlatformPermissions.OPS_USER_MESSAGES)
  async postMessage(
    @Body() messageData: AdminMessageRequest,
    @Req() request: RequestWithUser
  ): Promise<AdminMessageResponse> {
    try {
      // User is already authenticated and verified as admin by the guard
      const user = request.user;

      // Validate required fields
      if (
        !messageData.entity_type ||
        !messageData.entity_id ||
        !messageData.message
      ) {
        return {
          success: false,
          error:
            'Missing required fields: entity_type, entity_id, and message are required',
        };
      }

      // Validate entity type exists
      const entityTypeExists =
        await this.adminMessageService.validateEntityType(
          messageData.entity_type
        );
      if (!entityTypeExists) {
        return {
          success: false,
          error: `Invalid entity type: ${messageData.entity_type}`,
        };
      }

      // Create the message
      const messageId = await this.adminMessageService.createMessage(
        user.id,
        messageData.entity_type,
        messageData.entity_id,
        messageData.message
      );

      return {
        success: true,
        message_id: messageId,
      };
    } catch (error: any) {
      console.error('Error posting admin message:', error);
      return {
        success: false,
        error: error.message || 'Internal server error',
      };
    }
  }

  @Get('rental-listings/moderation')
  @RequirePermissions(PlatformPermissions.MODERATE_RENTALS)
  @ApiOperation({
    summary: 'List rental location listings for moderation (pending by default)',
  })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: [
      'pending',
      'rejected',
      'ai_reviewing',
      'proposal_pending',
      'all',
    ],
  })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiResponse({ status: 200, description: 'Paginated listings' })
  async listRentalListingsModeration(
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string
  ) {
    const result = await this.rentalListingModerationService.listModerationQueue({
      status,
      page: Number(page) || 1,
      limit: Number(limit) || 20,
    });
    return { success: true, ...result };
  }

  @Post('rental-listings/:listingId/approve')
  @RequirePermissions(PlatformPermissions.MODERATE_RENTALS)
  @ApiOperation({ summary: 'Approve a pending rental listing (visible in public catalog)' })
  @ApiParam({ name: 'listingId', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Listing approved' })
  @ApiResponse({ status: 400, description: 'Listing not pending' })
  async approveRentalListing(
    @Param('listingId') listingId: string,
    @Req() request: RequestWithUser
  ) {
    await this.rentalListingModerationService.approveListing(
      listingId,
      request.user.id
    );
    return { success: true };
  }

  @Post('rental-listings/:listingId/reject')
  @RequirePermissions(PlatformPermissions.MODERATE_RENTALS)
  @ApiOperation({
    summary: 'Reject a pending rental listing (requires reason; message + email to business)',
  })
  @ApiParam({ name: 'listingId', format: 'uuid' })
  @ApiBody({ type: RejectRentalListingDto })
  @ApiResponse({ status: 200, description: 'Listing rejected' })
  @ApiResponse({ status: 400, description: 'Invalid body or listing not pending' })
  async rejectRentalListing(
    @Param('listingId') listingId: string,
    @Body() body: RejectRentalListingDto,
    @Req() request: RequestWithUser
  ) {
    const reason = body.rejectionReason?.trim();
    if (!reason) {
      throw new HttpException(
        'rejectionReason is required',
        HttpStatus.BAD_REQUEST
      );
    }
    await this.rentalListingModerationService.rejectListing(
      listingId,
      request.user.id,
      reason
    );
    return { success: true };
  }

  @Get('rental-listings/ai-reviews')
  @RequirePermissions(PlatformPermissions.MODERATE_RENTALS)
  @ApiOperation({ summary: 'List AI review decisions for prompt tuning' })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: ['approved', 'rejected', 'proposal', 'failed', 'all'],
  })
  @ApiQuery({ name: 'adminFeedback', required: false })
  @ApiQuery({ name: 'promptVersion', required: false })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  async listAiReviews(
    @Query('status') status?: string,
    @Query('adminFeedback') adminFeedback?: string,
    @Query('promptVersion') promptVersion?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string
  ) {
    const result = await this.rentalListingAiReviewAdminService.listReviews({
      status,
      adminFeedback,
      promptVersion,
      page: Number(page) || 1,
      limit: Number(limit) || 20,
    });
    return { success: true, ...result };
  }

  @Get('rental-listings/ai-reviews/:reviewId')
  @RequirePermissions(PlatformPermissions.MODERATE_RENTALS)
  @ApiOperation({ summary: 'Get AI review detail for audit' })
  @ApiParam({ name: 'reviewId', format: 'uuid' })
  async getAiReview(@Param('reviewId') reviewId: string) {
    const review =
      await this.rentalListingAiReviewAdminService.getReview(reviewId);
    return { success: true, review };
  }

  @Post('rental-listings/ai-reviews/:reviewId/feedback')
  @RequirePermissions(PlatformPermissions.MODERATE_RENTALS)
  @ApiOperation({ summary: 'Agree/disagree with an AI review (prompt tuning)' })
  @ApiParam({ name: 'reviewId', format: 'uuid' })
  @ApiBody({ type: AiReviewFeedbackDto })
  async feedbackAiReview(
    @Param('reviewId') reviewId: string,
    @Body() body: AiReviewFeedbackDto,
    @Req() request: RequestWithUser
  ) {
    return this.rentalListingAiReviewAdminService.submitFeedback(
      reviewId,
      request.user.id,
      body
    );
  }

  @Post('rental-listings/ai-reviews/:reviewId/override')
  @RequirePermissions(PlatformPermissions.MODERATE_RENTALS)
  @ApiOperation({ summary: 'Override an AI review decision' })
  @ApiParam({ name: 'reviewId', format: 'uuid' })
  @ApiBody({ type: AiReviewOverrideDto })
  async overrideAiReview(
    @Param('reviewId') reviewId: string,
    @Body() body: AiReviewOverrideDto,
    @Req() request: RequestWithUser
  ) {
    return this.rentalListingAiReviewAdminService.override(
      reviewId,
      request.user.id,
      body
    );
  }

  @Get('items/moderation')
  @RequirePermissions(PlatformPermissions.MODERATE_ITEMS)
  @ApiOperation({
    summary: 'List sale items for moderation (pending by default)',
  })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: [
      'pending',
      'rejected',
      'ai_reviewing',
      'proposal_pending',
      'all',
    ],
  })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiResponse({ status: 200, description: 'Paginated items' })
  async listItemsModeration(
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string
  ) {
    const result = await this.itemModerationService.listModerationQueue({
      status,
      page: Number(page) || 1,
      limit: Number(limit) || 20,
    });
    return { success: true, ...result };
  }

  @Post('items/:itemId/approve')
  @RequirePermissions(PlatformPermissions.MODERATE_ITEMS)
  @ApiOperation({
    summary:
      'Approve a pending, AI-reviewing, or rejected sale item (overrule)',
  })
  @ApiParam({ name: 'itemId', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Item approved' })
  @ApiResponse({ status: 400, description: 'Item not approvable' })
  async approveSaleItem(
    @Param('itemId') itemId: string,
    @Req() request: RequestWithUser
  ) {
    await this.itemModerationService.approveItem(itemId, request.user.id);
    return { success: true };
  }

  @Post('items/:itemId/reject')
  @RequirePermissions(PlatformPermissions.MODERATE_ITEMS)
  @ApiOperation({
    summary:
      'Reject a pending sale item (requires reason; message + email to business)',
  })
  @ApiParam({ name: 'itemId', format: 'uuid' })
  @ApiBody({ type: RejectSaleItemDto })
  @ApiResponse({ status: 200, description: 'Item rejected' })
  @ApiResponse({ status: 400, description: 'Invalid body or item not pending' })
  async rejectSaleItem(
    @Param('itemId') itemId: string,
    @Body() body: RejectSaleItemDto,
    @Req() request: RequestWithUser
  ) {
    const reason = body.rejectionReason?.trim();
    if (!reason) {
      throw new HttpException(
        'rejectionReason is required',
        HttpStatus.BAD_REQUEST
      );
    }
    await this.itemModerationService.rejectItem(
      itemId,
      request.user.id,
      reason,
      body.rejectionCategory
    );
    return { success: true };
  }

  @Post('items/:itemId/ai-image-cleanup')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions(
    PlatformPermissions.MODERATE_ITEMS,
    PlatformPermissions.CATALOG_CROSS_BUSINESS
  )
  @ApiOperation({
    summary:
      'Queue rembg or AI image cleanup for a sale item (no merchant token charge)',
  })
  @ApiParam({ name: 'itemId', format: 'uuid' })
  @ApiBody({ type: RequestAiImageCleanupDto, required: false })
  @ApiResponse({ status: 201, description: 'Cleanup job queued' })
  @ApiResponse({ status: 400, description: 'No eligible images' })
  @ApiResponse({ status: 404, description: 'Item not found' })
  @ApiResponse({ status: 409, description: 'Cleanup already in progress' })
  async requestSaleItemAiImageCleanup(
    @Param('itemId') itemId: string,
    @Body() body: RequestAiImageCleanupDto,
    @Req() request: RequestWithUser
  ) {
    const result = await this.aiImageCleanupService.requestAdminItemCleanup(
      itemId,
      request.user.id,
      {
        imageIds: body?.imageIds,
        selections: body?.selections,
      }
    );
    return {
      success: true,
      jobId: result.job.id,
      status: result.job.status,
      appliedExistingReview: result.appliedExistingReview,
      ai_tokens_remaining: result.ai_tokens_remaining,
    };
  }

  @Post('items/:itemId/message')
  @RequirePermissions(PlatformPermissions.MODERATE_ITEMS)
  @ApiOperation({
    summary: 'Start a thread with the business about a sale item',
  })
  @ApiParam({ name: 'itemId', format: 'uuid' })
  @ApiBody({ type: MessageBusinessAboutItemDto })
  @ApiResponse({ status: 201, description: 'Thread created' })
  @ApiResponse({ status: 400, description: 'Invalid body' })
  @ApiResponse({ status: 404, description: 'Item not found' })
  async messageBusinessAboutItem(
    @Param('itemId') itemId: string,
    @Body() body: MessageBusinessAboutItemDto,
    @Req() request: RequestWithUser
  ) {
    const senderUserId = request.user?.id || request.user?.user_id;
    const result = await this.itemModerationService.messageBusinessAboutItem({
      itemId,
      senderUserId,
      body: body.body,
      subject: body.subject,
    });
    return { success: true, data: result };
  }

  @Get('items/ai-reviews')
  @RequirePermissions(PlatformPermissions.MODERATE_ITEMS)
  @ApiOperation({ summary: 'List sale-item AI review decisions for prompt tuning' })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: ['approved', 'rejected', 'proposal', 'failed', 'all'],
  })
  @ApiQuery({ name: 'adminFeedback', required: false })
  @ApiQuery({ name: 'promptVersion', required: false })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  async listItemAiReviews(
    @Query('status') status?: string,
    @Query('adminFeedback') adminFeedback?: string,
    @Query('promptVersion') promptVersion?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string
  ) {
    const result = await this.itemAiReviewAdminService.listReviews({
      status,
      adminFeedback,
      promptVersion,
      page: Number(page) || 1,
      limit: Number(limit) || 20,
    });
    return { success: true, ...result };
  }

  @Get('items/ai-reviews/:reviewId')
  @RequirePermissions(PlatformPermissions.MODERATE_ITEMS)
  @ApiOperation({ summary: 'Get sale-item AI review detail for audit' })
  @ApiParam({ name: 'reviewId', format: 'uuid' })
  async getItemAiReview(@Param('reviewId') reviewId: string) {
    const review = await this.itemAiReviewAdminService.getReview(reviewId);
    return { success: true, review };
  }

  @Post('items/ai-reviews/:reviewId/feedback')
  @RequirePermissions(PlatformPermissions.MODERATE_ITEMS)
  @ApiOperation({
    summary: 'Agree/disagree with a sale-item AI review (prompt tuning)',
  })
  @ApiParam({ name: 'reviewId', format: 'uuid' })
  @ApiBody({ type: ItemAiReviewFeedbackDto })
  async feedbackItemAiReview(
    @Param('reviewId') reviewId: string,
    @Body() body: ItemAiReviewFeedbackDto,
    @Req() request: RequestWithUser
  ) {
    return this.itemAiReviewAdminService.submitFeedback(
      reviewId,
      request.user.id,
      body
    );
  }

  @Post('items/ai-reviews/:reviewId/override')
  @RequirePermissions(PlatformPermissions.MODERATE_ITEMS)
  @ApiOperation({ summary: 'Override a sale-item AI review decision' })
  @ApiParam({ name: 'reviewId', format: 'uuid' })
  @ApiBody({ type: ItemAiReviewOverrideDto })
  async overrideItemAiReview(
    @Param('reviewId') reviewId: string,
    @Body() body: ItemAiReviewOverrideDto,
    @Req() request: RequestWithUser
  ) {
    return this.itemAiReviewAdminService.override(
      reviewId,
      request.user.id,
      body
    );
  }

  @Get('agents')
  @RequirePermissions(
    PlatformPermissions.MANAGE_AGENTS,
    PlatformPermissions.USERS_READ
  )
  async getAgents(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('search') search?: string,
    @Query('unverified') unverified?: string
  ) {
    try {
      const result = await this.adminService.getAgentsPaginated({
        page: Number(page) || 1,
        limit: Number(limit) || 10,
        search: search || '',
        unverifiedOnly: unverified === 'true',
        geo: await this.peopleWhere(PlatformPermissions.MANAGE_AGENTS, [
          'agent_addresses',
        ]),
      });
      return { success: true, ...result };
    } catch (error: any) {
      console.error('Error fetching agents:', error);
      return {
        success: false,
        error: error.message || 'Failed to fetch agents',
      };
    }
  }

  @Post('agents/:id/referral')
  @RequirePermissions(PlatformPermissions.MANAGE_AGENTS)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Apply a referral code to an agent who has none',
  })
  @ApiParam({ name: 'id', description: 'Agent UUID' })
  @ApiBody({ type: ApplyReferralDto })
  @ApiResponse({ status: 200, description: 'Referral applied' })
  @ApiResponse({ status: 409, description: 'Agent already has a referrer' })
  async applyAgentReferral(
    @Param('id') agentId: string,
    @Body() body: ApplyReferralDto
  ) {
    return this.adminReferralService.applyToAgent(agentId, body.code);
  }

  @Post('agents/:id/restore')
  @RequirePermissions(PlatformPermissions.MANAGE_AGENTS)
  @ApiOperation({
    summary: 'Restore suspended agent',
    description:
      'Set agent status back to active and record the restoration. Only for agents that were suspended (e.g. after 3 strikes in a month).',
  })
  @ApiParam({ name: 'id', description: 'Agent UUID' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: { reason: { type: 'string', description: 'Optional reason for restoration' } },
    },
  })
  @ApiResponse({ status: 200, description: 'Agent restored' })
  async restoreAgent(
    @Param('id') agentId: string,
    @Body() body: { reason?: string },
    @Req() request: RequestWithUser
  ) {
    const result = await this.adminService.restoreAgent(
      agentId,
      request.user.id,
      body?.reason
    );
    if (!result.success) {
      throw new HttpException(
        result.error ?? 'Failed to restore agent',
        HttpStatus.BAD_REQUEST
      );
    }
    return { success: true, message: 'Agent restored to active' };
  }

  @Patch('agents/:id')
  @RequirePermissions(PlatformPermissions.MANAGE_AGENTS)
  async updateAgent(@Param('id') agentId: string, @Body() body: any) {
    try {
      const {
        first_name,
        last_name,
        phone_number,
        is_verified,
        vehicle_type_id,
      } = body || {};

      const userUpdates: {
        first_name?: string;
        last_name?: string;
        phone_number?: string;
      } = {};

      if (typeof first_name === 'string') userUpdates.first_name = first_name;
      if (typeof last_name === 'string') userUpdates.last_name = last_name;
      if (typeof phone_number === 'string')
        userUpdates.phone_number = phone_number;

      const agentUpdates: { is_verified?: boolean; vehicle_type_id?: string } =
        {};
      if (typeof is_verified === 'boolean') agentUpdates.is_verified = is_verified;
      if (typeof vehicle_type_id === 'string')
        agentUpdates.vehicle_type_id = vehicle_type_id;

      const result = await this.adminService.updateAgent(
        agentId,
        userUpdates,
        agentUpdates
      );

      return {
        success: true,
        ...result,
      };
    } catch (error: any) {
      console.error('Error updating agent:', error);
      return {
        success: false,
        error: error.message || 'Failed to update agent',
      };
    }
  }

  @Get('agents/:agentId/id-documents')
  @RequirePermissions(
    PlatformPermissions.MANAGE_AGENTS,
    PlatformPermissions.USERS_READ
  )
  async getAgentIdDocuments(@Param('agentId') agentId: string) {
    try {
      await this.geo.assertAgent(
        await this.peopleScope(PlatformPermissions.MANAGE_AGENTS),
        agentId
      );
      const result = await this.adminService.getAgentIdDocuments(agentId);
      return { success: true, ...result };
    } catch (error: any) {
      console.error('Error fetching agent ID documents:', error);
      return {
        success: false,
        error: error.message || 'Failed to fetch agent ID documents',
      };
    }
  }

  @Get('clients')
  @RequirePermissions(
    PlatformPermissions.MANAGE_CLIENTS,
    PlatformPermissions.USERS_READ
  )
  async getClients(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('search') search?: string
  ) {
    try {
      const result = await this.adminService.getClientsPaginated({
        page: Number(page) || 1,
        limit: Number(limit) || 10,
        search: search || '',
        geo: await this.peopleWhere(PlatformPermissions.MANAGE_CLIENTS, [
          'client_addresses',
        ]),
      });
      return { success: true, ...result };
    } catch (error: any) {
      console.error('Error fetching clients:', error);
      return {
        success: false,
        error: error.message || 'Failed to fetch clients',
      };
    }
  }

  @Patch('clients/:id')
  @RequirePermissions(PlatformPermissions.MANAGE_CLIENTS)
  @ApiOperation({ summary: 'Update a client user profile' })
  async updateClient(@Param('id') clientId: string, @Body() body: any) {
    try {
      const { first_name, last_name, phone_number } = body || {};
      const userUpdates: {
        first_name?: string;
        last_name?: string;
        phone_number?: string;
      } = {};
      if (typeof first_name === 'string') userUpdates.first_name = first_name;
      if (typeof last_name === 'string') userUpdates.last_name = last_name;
      if (typeof phone_number === 'string')
        userUpdates.phone_number = phone_number;
      const user = await this.adminService.updateClientUser(
        clientId,
        userUpdates
      );
      return { success: true, user };
    } catch (error: any) {
      console.error('Error updating client:', error);
      return {
        success: false,
        error: error.message || 'Failed to update client',
      };
    }
  }

  @Patch('users/:id/internal')
  @RequireRoles(PlatformRoles.SUPERUSER)
  @ApiOperation({
    summary: 'Set users.internal (Rendasua employee referral commission tier)',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['internal'],
      properties: { internal: { type: 'boolean' } },
    },
  })
  async setUserInternal(
    @Param('id') userId: string,
    @Body() body: { internal?: boolean }
  ) {
    try {
      if (typeof body?.internal !== 'boolean') {
        throw new HttpException(
          { success: false, error: 'Body must include internal (boolean)' },
          HttpStatus.BAD_REQUEST
        );
      }
      const user = await this.adminService.setUserInternal(
        userId,
        body.internal
      );
      return {
        success: true,
        user,
        message: body.internal
          ? 'User marked as internal employee'
          : 'User unmarked as internal employee',
      };
    } catch (error: any) {
      if (error instanceof HttpException) throw error;
      console.error('Error updating user internal flag:', error);
      return {
        success: false,
        error: error.message || 'Failed to update user internal flag',
      };
    }
  }

  private async peopleScope(manageKey: string) {
    return this.geo.requireAny([manageKey, PlatformPermissions.USERS_READ]);
  }

  private async peopleWhere(manageKey: string, paths: string[]) {
    return this.geo.personaWhere(await this.peopleScope(manageKey), paths);
  }

  @Get('businesses')
  @RequirePermissions(
    PlatformPermissions.MANAGE_BUSINESSES,
    PlatformPermissions.USERS_READ
  )
  @ApiOperation({ summary: 'List businesses with optional triage filters' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({
    name: 'lifecycleStatus',
    required: false,
    description: 'created | contract_signed | active | suspended',
  })
  @ApiQuery({
    name: 'idDocumentStatus',
    required: false,
    description:
      'missing | pending | rejected | approved | not_approved (missing+pending+rejected)',
  })
  @ApiQuery({
    name: 'needsAttention',
    required: false,
    description:
      'When true, lifecycle != active OR ID is missing/pending/rejected',
  })
  async getBusinesses(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('search') search?: string,
    @Query('lifecycleStatus') lifecycleStatus?: string,
    @Query('idDocumentStatus') idDocumentStatus?: string,
    @Query('needsAttention') needsAttention?: string
  ) {
    try {
      const result = await this.adminService.getBusinessesPaginated({
        page: Number(page) || 1,
        limit: Number(limit) || 10,
        search: search || '',
        lifecycleStatus: lifecycleStatus || undefined,
        idDocumentStatus: idDocumentStatus || undefined,
        needsAttention:
          needsAttention === 'true' || needsAttention === '1',
        geo: await this.peopleWhere(PlatformPermissions.MANAGE_BUSINESSES, [
          'business_addresses',
          'business_locations',
        ]),
      });
      return { success: true, ...result };
    } catch (error: any) {
      console.error('Error fetching businesses:', error);
      return {
        success: false,
        error: error.message || 'Failed to fetch businesses',
      };
    }
  }

  @Post('businesses/:id/referral')
  @RequirePermissions(PlatformPermissions.MANAGE_BUSINESSES)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Apply a referral code to a business who has none',
  })
  @ApiParam({ name: 'id', description: 'Business UUID' })
  @ApiBody({ type: ApplyReferralDto })
  @ApiResponse({ status: 200, description: 'Referral applied' })
  @ApiResponse({ status: 409, description: 'Business already has a referrer' })
  async applyBusinessReferral(
    @Param('id') businessId: string,
    @Body() body: ApplyReferralDto
  ) {
    return this.adminReferralService.applyToBusiness(businessId, body.code);
  }

  @Get('businesses/:id/verification')
  @RequirePermissions(
    PlatformPermissions.MANAGE_BUSINESSES,
    PlatformPermissions.USERS_READ
  )
  @ApiOperation({ summary: 'Get business verification details for admin review' })
  @ApiParam({ name: 'id', description: 'Business UUID' })
  async getBusinessVerification(@Param('id') businessId: string) {
    try {
      await this.geo.assertBusiness(
        await this.peopleScope(PlatformPermissions.MANAGE_BUSINESSES),
        businessId
      );
      const data = await this.adminService.getBusinessVerificationDetails(businessId);
      return { success: true, data };
    } catch (error: any) {
      return {
        success: false,
        error: error.message || 'Failed to load verification details',
      };
    }
  }

  @Post('businesses/:id/payment-accounts/:provider/verify')
  @RequirePermissions(PlatformPermissions.MANAGE_BUSINESSES)
  @ApiOperation({ summary: 'Verify business payment account (e.g. mobile money)' })
  async verifyBusinessPayment(
    @Param('id') businessId: string,
    @Param('provider') provider: 'mobile_money' | 'stripe' | 'paypal' | 'bank_transfer',
    @Req() request: RequestWithUser
  ) {
    const data = await this.adminService.verifyBusinessPaymentAccount(
      businessId,
      provider,
      request.user.id
    );
    return { success: true, data };
  }

  @Post('businesses/:id/payment-accounts/:provider/reject')
  @RequirePermissions(PlatformPermissions.MANAGE_BUSINESSES)
  @ApiOperation({ summary: 'Reject business payment account verification' })
  async rejectBusinessPayment(
    @Param('id') businessId: string,
    @Param('provider') provider: 'mobile_money' | 'stripe' | 'paypal' | 'bank_transfer',
    @Body() body: { reason?: string }
  ) {
    const data = await this.adminService.rejectBusinessPaymentAccount(
      businessId,
      provider,
      body?.reason?.trim() || 'Verification rejected'
    );
    return { success: true, data };
  }

  @Post('businesses/:id/suspend')
  @RequirePermissions(PlatformPermissions.MANAGE_BUSINESSES)
  @ApiOperation({ summary: 'Suspend a business merchant account' })
  async suspendBusiness(
    @Param('id') businessId: string,
    @Body() body: { reason?: string },
    @Req() request: RequestWithUser
  ) {
    const data = await this.adminService.suspendBusiness(
      businessId,
      body?.reason?.trim() || 'Suspended by admin',
      request.user.id
    );
    return { success: true, data };
  }

  @Post('businesses/:id/reinstate')
  @RequirePermissions(PlatformPermissions.MANAGE_BUSINESSES)
  @ApiOperation({ summary: 'Reinstate a suspended business merchant account' })
  async reinstateBusiness(
    @Param('id') businessId: string,
    @Req() request: RequestWithUser
  ) {
    const data = await this.adminService.reinstateBusiness(
      businessId,
      request.user.id
    );
    return { success: true, data };
  }

  @Get('businesses/:id/contract')
  @RequirePermissions(PlatformPermissions.MANAGE_CONTRACTS)
  @ApiOperation({ summary: 'Get business contract history' })
  async getBusinessContract(@Param('id') businessId: string) {
    const data = await this.adminService.getBusinessContractHistory(businessId);
    return { success: true, data };
  }

  @Post('businesses/:id/contract/resend')
  @RequirePermissions(PlatformPermissions.MANAGE_CONTRACTS)
  @ApiOperation({ summary: 'Resend merchant contract' })
  async resendBusinessContract(@Param('id') businessId: string) {
    const data = await this.adminService.resendBusinessContract(businessId);
    return { success: true, data };
  }

  @Post('businesses/:id/contract/regenerate')
  @RequirePermissions(PlatformPermissions.MANAGE_CONTRACTS)
  @ApiOperation({ summary: 'Regenerate merchant contract document' })
  async regenerateBusinessContract(@Param('id') businessId: string) {
    await this.adminService.regenerateBusinessContract(businessId);
    return { success: true };
  }

  @Post('businesses/:id/merchant-agreement/retry-pdf')
  @RequirePermissions(PlatformPermissions.MANAGE_CONTRACTS)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Regenerate signed in-app merchant agreement PDF (ops)',
  })
  @ApiParam({ name: 'id', description: 'Business ID' })
  @ApiResponse({ status: 200, description: 'PDF generated and linked' })
  @ApiResponse({ status: 400, description: 'PDF generation still unavailable' })
  @ApiResponse({ status: 404, description: 'No agreement acceptance found' })
  async retryMerchantAgreementPdf(@Param('id') businessId: string) {
    const data =
      await this.businessVerificationService.retryMerchantAgreementPdfAsAdmin(
        businessId
      );
    return { success: true, data };
  }

  @Get('businesses/:id/contract/:contractId/download')
  @RequirePermissions(PlatformPermissions.MANAGE_CONTRACTS)
  @ApiOperation({ summary: 'Download signed contract PDF (admin)' })
  async downloadBusinessContract(
    @Param('id') businessId: string,
    @Param('contractId') contractId: string
  ) {
    const url = await this.adminService.getBusinessContractDownloadUrl(
      businessId,
      contractId,
      'pdf'
    );
    return { success: true, data: { url } };
  }

  @Get('businesses/:id/contract/:contractId/audit-certificate')
  @RequirePermissions(PlatformPermissions.MANAGE_CONTRACTS)
  @ApiOperation({ summary: 'Download contract audit certificate (admin)' })
  async downloadContractAudit(
    @Param('id') businessId: string,
    @Param('contractId') contractId: string
  ) {
    const url = await this.adminService.getBusinessContractDownloadUrl(
      businessId,
      contractId,
      'audit'
    );
    return { success: true, data: { url } };
  }

  @Post('businesses/:id/contract/:contractId/invalidate')
  @RequirePermissions(PlatformPermissions.MANAGE_CONTRACTS)
  @ApiOperation({ summary: 'Invalidate a signed contract' })
  async invalidateContract(
    @Param('contractId') contractId: string,
    @Body() body: { reason?: string },
    @Req() request: RequestWithUser
  ) {
    await this.adminService.invalidateBusinessContract(
      contractId,
      request.user.id,
      body?.reason?.trim() || 'Invalidated by admin'
    );
    return { success: true };
  }

  @Get('contract-templates')
  @RequirePermissions(PlatformPermissions.MANAGE_CONTRACTS)
  @ApiOperation({ summary: 'List contract template versions' })
  async listContractTemplates() {
    const data = await this.adminService.listContractTemplates();
    return { success: true, data };
  }

  @Post('contract-templates')
  @RequirePermissions(PlatformPermissions.MANAGE_CONTRACTS)
  @ApiOperation({ summary: 'Create a contract template version' })
  async createContractTemplate(
    @Body()
    body: {
      version: string;
      boldsignTemplateIdEn: string;
      boldsignTemplateIdFr?: string;
      title?: string;
      changelog?: string;
    },
    @Req() request: RequestWithUser
  ) {
    const data = await this.adminService.createContractTemplate({
      ...body,
      adminUserId: request.user.id,
    });
    return { success: true, data };
  }

  @Patch('contract-templates/:id/activate')
  @RequirePermissions(PlatformPermissions.MANAGE_CONTRACTS)
  @ApiOperation({ summary: 'Activate a contract template version' })
  async activateContractTemplate(@Param('id') templateId: string) {
    await this.adminService.activateContractTemplate(templateId);
    return { success: true };
  }

  @Patch('businesses/:id')
  @RequirePermissions(PlatformPermissions.MANAGE_BUSINESSES)
  @ApiOperation({
    summary: 'Update a business (admin only)',
    description:
      'Update business name, ai_tokens, withdrawal PIN flag, and owner user fields. Platform roles are managed via /admin/rbac.',
  })
  @ApiParam({ name: 'id', description: 'Business UUID' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        ai_tokens: { type: 'integer' },
        withdrawal_pin_enabled: { type: 'boolean' },
        first_name: { type: 'string' },
        last_name: { type: 'string' },
        phone_number: { type: 'string' },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Business updated' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  async updateBusiness(
    @Param('id') businessId: string,
    @Body()
    body: {
      name?: string;
      ai_tokens?: number;
      withdrawal_pin_enabled?: boolean;
      first_name?: string;
      last_name?: string;
      phone_number?: string;
    }
  ) {
    try {
      const userUpdates: {
        first_name?: string;
        last_name?: string;
        phone_number?: string;
      } = {};
      if (typeof body.first_name === 'string') userUpdates.first_name = body.first_name;
      if (typeof body.last_name === 'string') userUpdates.last_name = body.last_name;
      if (typeof body.phone_number === 'string')
        userUpdates.phone_number = body.phone_number;

      const businessUpdates: {
        name?: string;
        ai_tokens?: number;
        withdrawal_pin_enabled?: boolean;
      } = {};
      if (typeof body.name === 'string') businessUpdates.name = body.name;
      if (typeof body.ai_tokens === 'number') {
        if (!Number.isInteger(body.ai_tokens) || body.ai_tokens < 0) {
          return {
            success: false,
            error: 'ai_tokens must be a non-negative integer',
          };
        }
        businessUpdates.ai_tokens = body.ai_tokens;
      }
      if (typeof body.withdrawal_pin_enabled === 'boolean')
        businessUpdates.withdrawal_pin_enabled = body.withdrawal_pin_enabled;

      const result = await this.adminService.updateBusiness(
        businessId,
        userUpdates,
        businessUpdates
      );
      return { success: true, ...result };
    } catch (error: any) {
      console.error('Error updating business:', error);
      return {
        success: false,
        error: error.message || 'Failed to update business',
      };
    }
  }

  @Post('businesses/:id/withdrawal-pin')
  @RequirePermissions(PlatformPermissions.MANAGE_BUSINESSES)
  @ApiOperation({ summary: 'Set or clear a business withdrawal PIN (admin only)' })
  @ApiParam({ name: 'id', description: 'Business UUID' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        pin: { type: 'string', description: '4-digit PIN' },
        clearPin: { type: 'boolean', description: 'Clear the withdrawal PIN' },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'PIN updated' })
  @ApiResponse({ status: 400, description: 'Invalid request' })
  async setBusinessWithdrawalPin(
    @Param('id') businessId: string,
    @Body() body: { pin?: string; clearPin?: boolean }
  ) {
    const clearPin = body?.clearPin === true;
    const pin = String(body?.pin ?? '').trim();

    if (clearPin) {
      const business = await this.adminService.clearBusinessWithdrawalPin(businessId);
      return { success: true, business };
    }

    if (!/^\d{4}$/.test(pin)) {
      throw new HttpException(
        {
          success: false,
          message: 'pin must be a 4-digit string',
          error: 'INVALID_PIN_FORMAT',
        },
        HttpStatus.BAD_REQUEST
      );
    }

    const business = await this.adminService.setBusinessWithdrawalPin(businessId, pin);
    return { success: true, business };
  }

  @Get('users/:id/uploads')
  @RequirePermissions(PlatformPermissions.OPS_USER_DOCUMENTS)
  async getUserUploads(
    @Param('id') userId: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string
  ) {
    try {
      const result = await this.adminService.getUserUploads({
        userId,
        page: Number(page) || 1,
        limit: Number(limit) || 10,
      });
      return { success: true, ...result };
    } catch (error: any) {
      console.error('Error fetching user uploads:', error);
      return {
        success: false,
        error: error.message || 'Failed to fetch user uploads',
      };
    }
  }

  @Get('users/:id/messages')
  @RequirePermissions(PlatformPermissions.OPS_USER_MESSAGES)
  async getUserMessages(
    @Param('id') userId: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string
  ) {
    try {
      const result = await this.adminService.getUserMessages({
        userId,
        page: Number(page) || 1,
        limit: Number(limit) || 10,
      });
      return { success: true, ...result };
    } catch (error: any) {
      console.error('Error fetching user messages:', error);
      return {
        success: false,
        error: error.message || 'Failed to fetch user messages',
      };
    }
  }

  @Get('users/:id')
  @RequirePermissions(
    PlatformPermissions.MANAGE_CLIENTS,
    PlatformPermissions.USERS_READ
  )
  async getUserDetails(@Param('id') userId: string) {
    try {
      await this.geo.assertPerson(
        await this.peopleScope(PlatformPermissions.MANAGE_CLIENTS),
        userId
      );
      const result = await this.adminService.getUserDetails(userId);
      return { success: true, user: result };
    } catch (error: any) {
      console.error('Error fetching user details:', error);
      return {
        success: false,
        error: error.message || 'Failed to fetch user details',
      };
    }
  }

  @Get('commission-users')
  @RequirePermissions(PlatformPermissions.FINANCIAL_COMMISSIONS)
  @ApiOperation({
    summary: 'Get commission users',
    description:
      'Retrieve all users that receive commissions (partners and company account hq@rendasua.com) with their accounts',
  })
  @ApiResponse({
    status: 200,
    description: 'List of commission users with accounts',
    schema: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          email: { type: 'string', example: 'hq@rendasua.com' },
          first_name: { type: 'string' },
          last_name: { type: 'string' },
          phone_number: { type: 'string' },
          user_type_id: { type: 'string', example: 'partner' },
          accounts: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string', format: 'uuid' },
                currency: { type: 'string', example: 'XAF' },
                available_balance: { type: 'number' },
                withheld_balance: { type: 'number' },
                total_balance: { type: 'number' },
                is_active: { type: 'boolean' },
              },
            },
          },
        },
      },
    },
  })
  async getCommissionUsers() {
    try {
      const users = await this.adminService.getCommissionUsers();
      return { success: true, users };
    } catch (error: any) {
      console.error('Error fetching commission users:', error);
      return {
        success: false,
        error: error.message || 'Failed to fetch commission users',
      };
    }
  }

  @Get('accounts/:accountId/transactions')
  @RequirePermissions(PlatformPermissions.FINANCIAL_COMMISSIONS)
  @ApiOperation({
    summary: 'Get account transactions',
    description:
      'Retrieve paginated transactions for a specific account by account ID',
  })
  @ApiParam({
    name: 'accountId',
    description: 'Account UUID',
    type: 'string',
    format: 'uuid',
  })
  @ApiQuery({
    name: 'page',
    description: 'Page number (default: 1)',
    required: false,
    type: Number,
    example: 1,
  })
  @ApiQuery({
    name: 'limit',
    description: 'Items per page (default: 50)',
    required: false,
    type: Number,
    example: 50,
  })
  @ApiResponse({
    status: 200,
    description: 'Paginated account transactions',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        transactions: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', format: 'uuid' },
              account_id: { type: 'string', format: 'uuid' },
              amount: { type: 'number' },
              transaction_type: { type: 'string', example: 'deposit' },
              memo: { type: 'string' },
              reference_id: { type: 'string', format: 'uuid' },
              created_at: { type: 'string', format: 'date-time' },
              account: {
                type: 'object',
                properties: {
                  id: { type: 'string', format: 'uuid' },
                  currency: { type: 'string' },
                  user_id: { type: 'string', format: 'uuid' },
                },
              },
            },
          },
        },
        pagination: {
          type: 'object',
          properties: {
            page: { type: 'number' },
            limit: { type: 'number' },
            total: { type: 'number' },
            totalPages: { type: 'number' },
            hasNext: { type: 'boolean' },
            hasPrev: { type: 'boolean' },
          },
        },
      },
    },
  })
  async getAccountTransactions(
    @Param('accountId') accountId: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string
  ) {
    try {
      const result = await this.adminService.getAccountTransactions({
        accountId,
        page: page ? Number(page) : undefined,
        limit: limit ? Number(limit) : undefined,
      });
      return { success: true, ...result };
    } catch (error: any) {
      console.error('Error fetching account transactions:', error);
      return {
        success: false,
        error: error.message || 'Failed to fetch account transactions',
      };
    }
  }

  @Get('application-setup')
  @RequirePermissions(PlatformPermissions.CONFIG_APPLICATION_SETUP)
  @ApiOperation({
    summary: 'Get application setup for a country',
    description:
      'Returns delivery configs, country delivery configs, cancellation fee configuration, and delivery time slots for the given country.',
  })
  @ApiQuery({
    name: 'countryCode',
    required: true,
    type: String,
    description: 'ISO 3166-1 alpha-2 country code (e.g. GA, CM)',
  })
  @ApiResponse({
    status: 200,
    description: 'Application setup data for the country',
  })
  @ApiResponse({
    status: 400,
    description: 'Missing or invalid country code',
  })
  async getApplicationSetup(
    @Query('countryCode') countryCode?: string
  ): Promise<{
    success: boolean;
    data?: ApplicationSetupResponse;
    error?: string;
  }> {
    if (!countryCode || countryCode.length !== 2) {
      return {
        success: false,
        error: 'countryCode is required and must be a 2-letter ISO code',
      };
    }

    try {
      const data = await this.applicationSetupService.getApplicationSetup(
        countryCode
      );
      return { success: true, data };
    } catch (error: any) {
      console.error('Error fetching application setup:', error);
      return {
        success: false,
        error: error.message || 'Failed to fetch application setup',
      };
    }
  }

  @Post('application-setup/delivery-pricing')
  @RequirePermissions(PlatformPermissions.CONFIG_APPLICATION_SETUP)
  @ApiOperation({
    summary: 'Upsert delivery pricing for a country',
    description:
      'Updates only delivery price keys. Does not replace slots, states, or other configs.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: [
        'countryCode',
        'normal_delivery_base_fee',
        'per_km_delivery_fee',
        'max_delivery_fee',
        'delivery_availability_radius_km',
        'free_delivery_commission_threshold',
      ],
      properties: {
        countryCode: { type: 'string' },
        normal_delivery_base_fee: { type: 'number' },
        per_km_delivery_fee: { type: 'number' },
        max_delivery_fee: { type: 'number' },
        delivery_availability_radius_km: { type: 'number' },
        free_delivery_commission_threshold: { type: 'number' },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Pricing saved' })
  async upsertDeliveryPricing(
    @Body() body: DeliveryPricingInput & { countryCode?: string }
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const { countryCode, ...pricing } = body;
      await this.applicationSetupService.upsertDeliveryPricing(
        countryCode || '',
        pricing
      );
      return { success: true };
    } catch (error: any) {
      return {
        success: false,
        error: error.message || 'Failed to save delivery pricing',
      };
    }
  }


  @Get('countries')
  @RequirePermissions(PlatformPermissions.CONFIG_COUNTRY_ONBOARDING)
  @ApiOperation({
    summary: 'List all onboarded countries and latest onboarding run',
  })
  async listAdminCountries(@Req() request: RequestWithUser) {
    await this.countryOnboardingWizardService.assertGlobalOnboardingAccess(
      request.user?.id
    );
    const countries = await this.countryOnboardingWizardService.listCountries();
    return { success: true, countries };
  }

  @Post('countries/onboard')
  @RequirePermissions(PlatformPermissions.CONFIG_COUNTRY_ONBOARDING)
  @ApiOperation({
    summary: 'Dry-run or commit full onboarding for a new or existing country',
    description:
      'Idempotently creates all country configuration, pricing, delivery, payment rail (auto-enabling Cash at Pickup for non-Stripe rails), referral grid, and HQ account defaults inside a single transaction.',
  })
  async onboardCountry(
    @Body() body: OnboardCountryRequestDto,
    @Req() request: RequestWithUser,
    @Headers('idempotency-key') idempotencyKey?: string
  ) {
    await this.countryOnboardingWizardService.assertGlobalOnboardingAccess(
      request.user?.id
    );
    const data = await this.countryOnboardingWizardService.onboardCountry(
      body,
      request.user?.id,
      idempotencyKey
    );
    return { success: true, data };
  }

  @Post('countries/:countryCode/launch')
  @RequirePermissions(PlatformPermissions.CONFIG_COUNTRY_ONBOARDING)
  @ApiOperation({
    summary: 'Launch a preview or paused country live',
  })
  async launchCountry(
    @Param('countryCode') countryCode: string,
    @Req() request: RequestWithUser,
    @Headers('idempotency-key') idempotencyKey?: string
  ) {
    await this.countryOnboardingWizardService.assertGlobalOnboardingAccess(
      request.user?.id
    );
    const data = await this.countryOnboardingWizardService.launchCountry(
      countryCode,
      request.user?.id,
      idempotencyKey
    );
    return { success: true, data };
  }

  @Post('countries/:countryCode/pause')
  @RequirePermissions(PlatformPermissions.CONFIG_COUNTRY_ONBOARDING)
  @ApiOperation({
    summary: 'Pause a live country (hides country and closes signup while retaining all data)',
  })
  async pauseCountry(
    @Param('countryCode') countryCode: string,
    @Req() request: RequestWithUser,
    @Headers('idempotency-key') idempotencyKey?: string
  ) {
    await this.countryOnboardingWizardService.assertGlobalOnboardingAccess(
      request.user?.id
    );
    const data = await this.countryOnboardingWizardService.pauseCountry(
      countryCode,
      request.user?.id,
      idempotencyKey
    );
    return { success: true, data };
  }

  @Post('countries/:countryCode/rollback')
  @RequirePermissions(PlatformPermissions.CONFIG_COUNTRY_ONBOARDING)
  @ApiOperation({
    summary: 'Roll back a preview country that has no users or orders',
  })
  async rollbackPreviewCountry(
    @Param('countryCode') countryCode: string,
    @Req() request: RequestWithUser,
    @Headers('idempotency-key') idempotencyKey?: string
  ) {
    await this.countryOnboardingWizardService.assertGlobalOnboardingAccess(
      request.user?.id
    );
    const data =
      await this.countryOnboardingWizardService.rollbackPreviewCountry(
        countryCode,
        request.user?.id,
        idempotencyKey
      );
    return { success: true, data };
  }

  @Get('country-onboarding/:countryCode')
  @RequirePermissions(PlatformPermissions.CONFIG_COUNTRY_ONBOARDING)
  @ApiOperation({
    summary: 'Get country onboarding configuration',
    description:
      'Returns delivery time slots, country delivery configs, and supported states for the given country.',
  })
  @ApiParam({
    name: 'countryCode',
    required: true,
    type: String,
    description: 'ISO 3166-1 alpha-2 country code (e.g. GA, CM)',
  })
  @ApiResponse({
    status: 200,
    description: 'Country onboarding configuration for the country',
  })
  @ApiResponse({
    status: 400,
    description: 'Missing or invalid country code',
  })
  async getCountryOnboardingConfig(
    @Param('countryCode') countryCode: string
  ): Promise<{
    success: boolean;
    data?: CountryOnboardingConfigDto;
    error?: string;
  }> {
    if (!countryCode || countryCode.length !== 2) {
      return {
        success: false,
        error: 'countryCode is required and must be a 2-letter ISO code',
      };
    }

    try {
      const data =
        await this.countryOnboardingService.getCountryOnboardingConfig(
          countryCode
        );
      return { success: true, data };
    } catch (error: any) {
      console.error('Error fetching country onboarding config:', error);
      return {
        success: false,
        error: error.message || 'Failed to fetch country onboarding config',
      };
    }
  }

  @Post('country-onboarding/apply')
  @RequirePermissions(PlatformPermissions.CONFIG_COUNTRY_ONBOARDING)
  @ApiOperation({
    summary: 'Apply country onboarding configuration',
    description:
      'Replaces existing delivery time slots, country delivery configs, and supported states for the given country with the provided configuration.',
  })
  @ApiBody({
    description: 'Country onboarding configuration payload',
  })
  @ApiResponse({
    status: 200,
    description: 'Country onboarding configuration applied successfully',
  })
  async applyCountryOnboardingConfig(
    @Body() body: CountryOnboardingConfigDto
  ): Promise<{ success: boolean; error?: string }> {
    try {
      await this.countryOnboardingService.applyCountryOnboardingConfig(body);
      return { success: true };
    } catch (error: any) {
      console.error('Error applying country onboarding config:', error);
      return {
        success: false,
        error: error.message || 'Failed to apply country onboarding config',
      };
    }
  }

  @Get('location-transfers')
  @RequirePermissions(PlatformPermissions.LOCATIONS_TRANSFERS_ADMIN)
  @ApiOperation({ summary: 'List all business location transfer requests' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiQuery({ name: 'status', required: false })
  @ApiQuery({ name: 'search', required: false })
  @ApiResponse({ status: 200, description: 'Transfer requests retrieved' })
  async getLocationTransfers(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('status') status?: string,
    @Query('search') search?: string
  ) {
    try {
      const result = await this.transferService.listAllAdmin({
        page: Number(page) || 1,
        limit: Number(limit) || 20,
        status: status || undefined,
        search: search || undefined,
      });
      return { success: true, ...result };
    } catch (error: any) {
      return {
        success: false,
        error: error.message || 'Failed to load location transfers',
      };
    }
  }

  @Post('location-transfers/:id/cancel')
  @RequirePermissions(PlatformPermissions.LOCATIONS_TRANSFERS_ADMIN)
  @ApiOperation({ summary: 'Cancel a pending location transfer as admin' })
  @ApiParam({ name: 'id', description: 'Transfer request UUID' })
  async cancelLocationTransfer(
    @Param('id') id: string,
    @Req() request: RequestWithUser
  ) {
    try {
      const requestRow = await this.transferService.cancel(id, {
        isAdmin: true,
        userId: request.user?.id || request.user?.user_id,
      });
      return { success: true, data: { request: requestRow } };
    } catch (error: any) {
      throw new HttpException(
        {
          success: false,
          error: error?.response?.error || error.message || 'Cancel failed',
        },
        error?.status || HttpStatus.BAD_REQUEST
      );
    }
  }

  @Post('threads')
  @RequirePermissions(PlatformPermissions.OPS_USER_MESSAGES)
  @ApiOperation({ summary: 'Create a superuser-to-user conversation thread' })
  @ApiBody({
    schema: {
      properties: {
        recipientUserId: { type: 'string' },
        subject: { type: 'string' },
        body: { type: 'string' },
      },
      required: ['recipientUserId', 'body'],
    },
  })
  @ApiResponse({ status: 201, description: 'Thread created' })
  async createThread(
    @Body() dto: { recipientUserId: string; subject?: string; body: string },
    @Req() request: RequestWithUser
  ) {
    try {
      const senderUserId = request.user?.id || request.user?.user_id;
      const result = await this.threadsService.createThread({
        senderUserId,
        recipientUserId: dto.recipientUserId,
        body: dto.body,
        subject: dto.subject,
      });
      return { success: true, data: result };
    } catch (error: any) {
      return { success: false, error: error.message || 'Failed to create thread' };
    }
  }

}
