import { PhoneRequiredService } from '../users/phone-required.service';
import { HasuraUserService } from '../hasura/hasura-user.service';
import {
  Body,
  Optional,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpException,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UsePipes,
  ValidationPipe,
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
import { Throttle } from '@nestjs/throttler';
import { Public } from '../auth/public.decorator';
import { CreateBusinessRentalItemDto } from './dto/create-business-rental-item.dto';
import { CreateBusinessRentalListingDto } from './dto/create-business-rental-listing.dto';
import { PublishBusinessRentalListingDto } from './dto/publish-business-rental-listing.dto';
import { CreateRentalCategoryDto } from './dto/create-rental-category.dto';
import { PresignBaselinePhotoDto, SetInspectionOptInDto, UpdateBusinessRentalItemDto } from './dto/update-business-rental-item.dto';
import { InspectionOptInService } from './inspection/inspection-optin.service';
import { UpdateBusinessRentalListingDto } from './dto/update-business-rental-listing.dto';
import { CreateRentalBookingDto } from './dto/create-rental-booking.dto';
import { RetryRentalBookingPaymentDto } from './dto/retry-rental-booking-payment.dto';
import { CreateRentalRequestDto } from './dto/create-rental-request.dto';
import { UpdateRentalRequestDto } from './dto/update-rental-request.dto';
import { RespondRentalRequestDto } from './dto/respond-rental-request.dto';
import { AcceptAndStartRentalDto, StartRentalDto } from './dto/accept-and-start-rental.dto';
import { VerifyRentalStartPinDto } from './dto/verify-rental-start-pin.dto';
import { ConfirmRentalReturnDto } from './dto/confirm-rental-return.dto';
import { RentalBookingMessagingService } from './rental-booking-messaging.service';
import { requestPolicyIdPipe } from './rental-request-policy';
import { RentalNotReceivedService } from './inspection/rental-not-received.service';
import { RentalRenterReturnService } from './renter-return/rental-renter-return.service';
import { RentalStartPinShareService } from './rental-start-pin-share.service';
import { readLatestCardEndAt } from './rental-card-window';
import { RentalsService } from './rentals.service';
import { DeclineConditionDto, DeclinePhotoPresignDto } from './pickup-decline/pickup-decline.dto';
import { RentalConditionPhotosService } from './pickup-decline/rental-condition-photos.service';
import { RentalPickupDeclineService } from './pickup-decline/rental-pickup-decline.service';
import { BusinessRentalItemActivityQueryDto } from './dto/business-rental-item-activity.dto';
import { RentalDefaultBufferHoursDto } from './dto/rental-buffer-hours.dto';
import { RentalBuffersConfigService } from './rental-buffers-config.service';

@ApiTags('rentals')
@ApiBearerAuth('access-token')
@Controller('rentals')
@Throttle({ short: { limit: 60, ttl: 60000 } })
export class RentalsController {
  constructor(
    private readonly rentalsService: RentalsService,
    private readonly rentalBookingMessaging: RentalBookingMessagingService,
    private readonly rentalStartPinShare: RentalStartPinShareService,
    private readonly notReceived: RentalNotReceivedService,
    private readonly renterReturns: RentalRenterReturnService,
    private readonly inspectionOptIn: InspectionOptInService,
    private readonly pickupDecline: RentalPickupDeclineService,
    private readonly conditionPhotos: RentalConditionPhotosService,
    private readonly buffersConfig: RentalBuffersConfigService,
    private readonly hasuraUserService: HasuraUserService,
    @Optional() private readonly phoneRequired?: PhoneRequiredService
  ) {}

  @Public()
  @Get('categories')
  @ApiOperation({ summary: 'List rental categories (public)' })
  @ApiResponse({ status: 200, description: 'Categories returned' })
  async listCategories() {
    const categories = await this.rentalsService.listRentalCategories();
    return { success: true, data: { categories } };
  }

  @Post('categories')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a rental category (business)' })
  @ApiBody({ type: CreateRentalCategoryDto })
  @ApiResponse({ status: 201, description: 'Category created or existing match returned' })
  @ApiResponse({ status: 400, description: 'Invalid category name' })
  async createCategory(@Body() body: CreateRentalCategoryDto) {
    const category = await this.rentalsService.createRentalCategory(body.name);
    return { success: true, data: { category } };
  }

  @Public()
  @Get('listings')
  @ApiOperation({
    summary:
      'List active rental location listings scoped by client country/state (or supported countries); optional sort, search, category, pagination',
  })
  @ApiQuery({
    name: 'country_code',
    required: false,
    description:
      'ISO country code (anonymous; logged-in users use primary address on server)',
  })
  @ApiQuery({ name: 'state', required: false, description: 'State / region name' })
  @ApiQuery({
    name: 'sort',
    required: false,
    enum: ['relevance', 'newest', 'fastest', 'cheapest', 'expensive'],
    description: 'Sort mode (fastest uses distance when user has a primary address)',
  })
  @ApiQuery({ name: 'page', required: false, description: 'Page number (1-based)' })
  @ApiQuery({ name: 'limit', required: false, description: 'Page size (max 50)' })
  @ApiQuery({ name: 'q', required: false, description: 'Search query' })
  @ApiQuery({ name: 'category_id', required: false, description: 'Rental category UUID' })
  @ApiQuery({ name: 'min_price', required: false, description: 'Min hourly price' })
  @ApiQuery({ name: 'max_price', required: false, description: 'Max hourly price' })
  @ApiQuery({
    name: 'operation_mode',
    required: false,
    enum: ['business_operated', 'take_home'],
    description: 'Filter by rental operation mode',
  })
  @ApiQuery({
    name: 'origin_lat',
    required: false,
    type: Number,
    description: 'Browser/device latitude for proximity sort and distance',
  })
  @ApiQuery({
    name: 'origin_lng',
    required: false,
    type: Number,
    description: 'Browser/device longitude for proximity sort and distance',
  })
  @ApiQuery({
    name: 'business_location_id',
    required: false,
    description: 'Filter listings to a single business location',
  })
  @ApiResponse({ status: 200, description: 'Listings returned' })
  async listPublicListings(
    @Query('country_code') country_code?: string,
    @Query('state') state?: string,
    @Query('sort') sort?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('q') q?: string,
    @Query('category_id') category_id?: string,
    @Query('min_price') min_price?: string,
    @Query('max_price') max_price?: string,
    @Query('operation_mode') operation_mode?: string,
    @Query('origin_lat') origin_lat?: string,
    @Query('origin_lng') origin_lng?: string,
    @Query('business_location_id') business_location_id?: string
  ) {
    const oLat =
      origin_lat !== undefined ? Number.parseFloat(origin_lat) : undefined;
    const oLng =
      origin_lng !== undefined ? Number.parseFloat(origin_lng) : undefined;
    const result = await this.rentalsService.listPublicRentalListings({
      country_code,
      state,
      sort,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
      q,
      category_id,
      min_price: min_price != null ? Number(min_price) : undefined,
      max_price: max_price != null ? Number(max_price) : undefined,
      operation_mode,
      ...(Number.isFinite(oLat) && { origin_lat: oLat }),
      ...(Number.isFinite(oLng) && { origin_lng: oLng }),
      business_location_id,
    });
    return {
      success: true,
      data: {
        listings: result.items,
        items: result.items,
        total: result.total,
        page: result.page,
        limit: result.limit,
      },
    };
  }

  @Public()
  @Get('top-locations')
  @ApiOperation({
    summary:
      'Nearest rental locations when origin is known; otherwise top by listing count',
  })
  @ApiQuery({ name: 'country_code', required: false })
  @ApiQuery({ name: 'state', required: false })
  @ApiQuery({ name: 'origin_lat', required: false, type: Number })
  @ApiQuery({ name: 'origin_lng', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiResponse({ status: 200, description: 'Top rental locations returned' })
  async listTopLocations(
    @Query('country_code') country_code?: string,
    @Query('state') state?: string,
    @Query('origin_lat') origin_lat?: string,
    @Query('origin_lng') origin_lng?: string,
    @Query('limit') limit?: string
  ) {
    const oLat =
      origin_lat !== undefined ? Number.parseFloat(origin_lat) : undefined;
    const oLng =
      origin_lng !== undefined ? Number.parseFloat(origin_lng) : undefined;
    const take = limit ? Number.parseInt(limit, 10) : 5;
    const locations = await this.rentalsService.getTopRentalLocations(
      Number.isFinite(take) ? take : 5,
      {
        country_code,
        state,
        ...(Number.isFinite(oLat) && { origin_lat: oLat }),
        ...(Number.isFinite(oLng) && { origin_lng: oLng }),
      }
    );
    return { success: true, data: { locations } };
  }

  @Public()
  @Get('listings/:listingId/booked-windows')
  @ApiOperation({
    summary:
      'List start/end instants of bookings that block this listing (public catalog only)',
  })
  @ApiParam({ name: 'listingId', format: 'uuid' })
  @ApiQuery({ name: 'country_code', required: false })
  @ApiQuery({ name: 'state', required: false })
  @ApiResponse({
    status: 200,
    description:
      '{ success: true, data: { windows: Array<{ startAt, endAt, blockedEndAt, unitsBooked }>, buffers: { pickupWindowHours, returnBufferHours, ongoingUnits } | null } }. Ongoing rentals hold ongoingUnits on every date and are not listed as windows; each window also blocks its return buffer (blockedEndAt).',
  })
  @ApiResponse({ status: 404, description: 'Listing not found or not visible' })
  async listListingBookedWindows(
    @Param('listingId') listingId: string,
    @Query('country_code') country_code?: string,
    @Query('state') state?: string
  ) {
    const availability = await this.rentalsService.listTakenRentalBookingWindowsForPublicListing(
      listingId,
      { country_code, state }
    );
    if (availability === null) {
      throw new NotFoundException('Listing not found');
    }
    return {
      success: true,
      data: { windows: availability.windows, buffers: availability.buffers, ...availability.card },
    };
  }

  @Public()
  @Get('listings/:listingId')
  @ApiOperation({
    summary:
      'Get one public rental location listing by id (RLS applies; 404 if not visible)',
  })
  @ApiParam({ name: 'listingId', format: 'uuid' })
  @ApiQuery({
    name: 'country_code',
    required: false,
    description: 'Anonymous geo hint; must match listing region when set',
  })
  @ApiQuery({ name: 'state', required: false })
  @ApiResponse({ status: 200, description: 'Listing returned' })
  @ApiResponse({ status: 404, description: 'Listing not found' })
  async getPublicListing(
    @Param('listingId') listingId: string,
    @Query('country_code') country_code?: string,
    @Query('state') state?: string
  ) {
    const listing = await this.rentalsService.getPublicRentalListingById(
      listingId,
      { country_code, state }
    );
    if (!listing) {
      throw new NotFoundException('Listing not found');
    }
    const country = listing.business_location?.address?.country;
    const inspection_policy_version = await this.rentalsService.listingInspectionPolicy(
      country,
      listing.rental_item?.id
    );
    const card = await this.rentalsService.cardWindowFieldsFor(
      country,
      readLatestCardEndAt(listing),
      inspection_policy_version != null
    );
    return {
      success: true,
      data: { listing: Object.assign(listing, card, { inspection_policy_version }) },
    };
  }

  @Get('business/items')
  @ApiOperation({ summary: 'List rental catalog items for the current business' })
  @ApiResponse({ status: 200, description: 'Items returned' })
  @ApiResponse({ status: 403, description: 'Not a business user' })
  async getBusinessItems() {
    const items = await this.rentalsService.getBusinessRentalItems();
    return { success: true, data: { items } };
  }

  @Get('business/requests')
  @ApiOperation({
    summary: 'List rental requests for listings owned by the current business',
  })
  @ApiQuery({
    name: 'page',
    required: false,
    description: 'Page number (1-based)',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: 'Page size (default 50, max 100). Pending requests are uncapped when rentals_dashboard_requests_enabled is on.',
  })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: [
      'pending',
      'available',
      'unavailable',
      'booked',
      'expired',
      'cancelled',
    ],
    description: 'Filter by request status',
  })
  @ApiQuery({ name: 'id', required: false, description: 'Load one request by id' })
  @ApiResponse({ status: 200, description: 'Requests returned' })
  @ApiResponse({ status: 403, description: 'Not a business user' })
  async getBusinessRequests(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('status') status?: string,
    @Query('id') id?: string
  ) {
    const result = await this.rentalsService.getBusinessRentalRequests({
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
      status,
      id,
    });
    return {
      success: true,
      data: {
        requests: result.requests,
        total: result.total,
        page: result.page,
        limit: result.limit,
        expiryNotices: result.expiryNotices,
      },
    };
  }

  @Get('business/schedule')
  @ApiOperation({
    summary: 'List rental schedule bookings for a selected business rental item',
  })
  @ApiQuery({
    name: 'rental_item_id',
    required: true,
    description: 'Rental item id to load schedule for',
  })
  @ApiResponse({ status: 200, description: 'Schedule returned' })
  @ApiResponse({ status: 403, description: 'Not a business user' })
  async getBusinessSchedule(@Query('rental_item_id') rentalItemId: string) {
    const schedule = await this.rentalsService.getBusinessRentalSchedule(
      rentalItemId
    );
    return { success: true, data: { schedule } };
  }

  @Get('business/return-confirmations')
  @ApiOperation({
    summary:
      'List active or awaiting-return bookings whose renter reported the item returned and the business has not confirmed',
  })
  @ApiResponse({ status: 200, description: 'Bookings returned, oldest report first' })
  @ApiResponse({ status: 403, description: 'Not a business user' })
  async getBusinessReturnConfirmations() {
    const bookings = await this.renterReturns.listForBusiness();
    return { success: true, data: { bookings } };
  }

  @Get('business/settings')
  @ApiOperation({
    summary:
      'Rental pickup window and return buffer: platform/country defaults, business defaults and each location (with the resolved value and where it comes from)',
  })
  @ApiResponse({ status: 200, description: 'Settings returned' })
  @ApiResponse({ status: 403, description: 'Not a business user' })
  async getBusinessRentalSettings() {
    const settings = await this.buffersConfig.getBusinessSettings();
    return { success: true, data: { settings } };
  }

  @Patch('business/settings')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  @ApiOperation({
    summary:
      'Update business-wide rental pickup window and return buffer defaults (null resets to the platform/country default)',
  })
  @ApiBody({ type: RentalDefaultBufferHoursDto })
  @ApiResponse({ status: 200, description: 'Settings updated and returned' })
  @ApiResponse({ status: 400, description: 'Hours out of range' })
  @ApiResponse({ status: 403, description: 'Not a business user' })
  async updateBusinessRentalSettings(@Body() dto: RentalDefaultBufferHoursDto) {
    const settings = await this.buffersConfig.updateBusinessSettings(dto);
    return { success: true, data: { settings } };
  }

  @Post('business/items')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a rental item for the current business' })
  @ApiBody({ type: CreateBusinessRentalItemDto })
  @ApiResponse({ status: 201, description: 'Item created' })
  async createBusinessItem(@Body() dto: CreateBusinessRentalItemDto) {
    const id = await this.rentalsService.createBusinessRentalItem(dto);
    return { success: true, data: { id } };
  }

  @Post('business/listings')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Add a location listing for a rental item (starts as draft)',
  })
  @ApiBody({ type: CreateBusinessRentalListingDto })
  @ApiResponse({ status: 201, description: 'Draft listing created' })
  async createBusinessListing(@Body() dto: CreateBusinessRentalListingDto) {
    const id = await this.rentalsService.createBusinessRentalListing(dto);
    return { success: true, data: { id } };
  }

  @Post('business/listings/:listingId/publish')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  @ApiOperation({
    summary:
      'Publish a draft rental listing (submits for AI/manual moderation)',
  })
  @ApiParam({ name: 'listingId', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Listing submitted for review' })
  @ApiResponse({ status: 400, description: 'Listing is not a draft' })
  @ApiResponse({ status: 404, description: 'Listing not found' })
  async publishBusinessListing(
    @Param('listingId') listingId: string,
    @Body() body: PublishBusinessRentalListingDto
  ) {
    const listing = await this.rentalsService.publishBusinessRentalListing(
      listingId,
      body?.take_home_acknowledged
    );
    return { success: true, data: { listing } };
  }

  @Get('business/items/:itemId')
  @ApiOperation({ summary: 'Get rental item detail for the current business' })
  @ApiParam({ name: 'itemId', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Item returned' })
  @ApiResponse({ status: 403, description: 'Not a business user' })
  @ApiResponse({ status: 404, description: 'Item not found' })
  async getBusinessItemById(@Param('itemId') itemId: string) {
    const item = await this.rentalsService.getBusinessRentalItemById(itemId);
    return { success: true, data: { item } };
  }

  @Get('business/items/:itemId/activity')
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  @ApiOperation({
    summary: 'Rental activity and stats for one business catalog item',
  })
  @ApiParam({ name: 'itemId', format: 'uuid' })
  @ApiQuery({ name: 'scope', required: false, enum: ['all', 'upcoming', 'past'] })
  @ApiQuery({ name: 'page', required: false, description: 'Page number (1-based)' })
  @ApiQuery({ name: 'limit', required: false, description: 'Page size (default 20, max 100)' })
  @ApiResponse({ status: 200, description: 'Activity returned' })
  @ApiResponse({ status: 403, description: 'Not a business user' })
  @ApiResponse({ status: 404, description: 'Item not found' })
  async getBusinessItemActivity(
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Query() query: BusinessRentalItemActivityQueryDto
  ) {
    const data = await this.rentalsService.getBusinessRentalItemActivity(itemId, query);
    return { success: true, data };
  }

  @Patch('business/items/:itemId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update a rental item owned by the current business' })
  @ApiParam({ name: 'itemId', format: 'uuid' })
  @ApiBody({ type: UpdateBusinessRentalItemDto })
  @ApiResponse({ status: 200, description: 'Item updated' })
  @ApiResponse({ status: 400, description: 'Invalid payload' })
  @ApiResponse({ status: 404, description: 'Item not found' })
  async updateBusinessItem(
    @Param('itemId') itemId: string,
    @Body() dto: UpdateBusinessRentalItemDto
  ) {
    await this.rentalsService.updateBusinessRentalItem(itemId, dto);
    return { success: true };
  }

  @Post('business/items/:itemId/inspection')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Turn inspection on or off for a rental item. On requires a full baseline.' })
  @ApiParam({ name: 'itemId', format: 'uuid' })
  @ApiBody({ type: SetInspectionOptInDto })
  @ApiResponse({ status: 200, description: 'Opt-in saved' })
  @ApiResponse({ status: 400, description: 'Baseline photos are incomplete' })
  setInspectionOptIn(@Param('itemId', ParseUUIDPipe) itemId: string, @Body() dto: SetInspectionOptInDto) {
    return this.inspectionOptIn.setOptIn(itemId, dto.enabled);
  }

  @Post('business/items/:itemId/baseline/presign')
  @ApiOperation({ summary: 'Presign a private baseline photo for an item' })
  @ApiParam({ name: 'itemId', format: 'uuid' })
  @ApiBody({ type: PresignBaselinePhotoDto })
  @ApiResponse({ status: 201, description: 'Upload URL returned' })
  presignBaseline(
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: PresignBaselinePhotoDto,
    @Headers('x-rendasua-platform') platform?: string,
    @Headers('x-client-platform') clientPlatform?: string
  ) {
    return this.inspectionOptIn.presignBaseline(itemId, { ...dto, platform: platform ?? clientPlatform });
  }

  @Post('business/items/:itemId/baseline/:photoId/finalize')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark a baseline photo ready after the upload' })
  @ApiParam({ name: 'itemId', format: 'uuid' })
  @ApiParam({ name: 'photoId', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Baseline photo ready' })
  @ApiResponse({ status: 404, description: 'Photo not found' })
  finalizeBaseline(
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Param('photoId', ParseUUIDPipe) photoId: string
  ) {
    return this.inspectionOptIn.finalizeBaseline(itemId, photoId);
  }

  @Patch('business/listings/:listingId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Update a rental location listing owned by the current business',
  })
  @ApiParam({ name: 'listingId', format: 'uuid' })
  @ApiBody({ type: UpdateBusinessRentalListingDto })
  @ApiResponse({ status: 200, description: 'Listing updated' })
  @ApiResponse({ status: 400, description: 'Invalid payload' })
  @ApiResponse({ status: 404, description: 'Listing not found' })
  async updateBusinessListing(
    @Param('listingId') listingId: string,
    @Body() dto: UpdateBusinessRentalListingDto
  ) {
    await this.rentalsService.updateBusinessRentalListing(listingId, dto);
    return { success: true };
  }

  @Delete('business/listings/:listingId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Soft-delete a rental location listing (no active bookings or open requests)',
  })
  @ApiParam({ name: 'listingId', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Listing removed from catalog' })
  @ApiResponse({ status: 403, description: 'Not a business user' })
  @ApiResponse({ status: 404, description: 'Listing not found' })
  @ApiResponse({
    status: 409,
    description: 'Blocked by active bookings or open requests',
  })
  async deleteBusinessListing(@Param('listingId') listingId: string) {
    await this.rentalsService.softDeleteBusinessRentalListing(listingId);
    return { success: true };
  }

  @Delete('business/items/:itemId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Soft-delete a rental catalog item and all its listings (no active bookings or open requests)',
  })
  @ApiParam({ name: 'itemId', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Item removed from catalog' })
  @ApiResponse({ status: 403, description: 'Not a business user' })
  @ApiResponse({ status: 404, description: 'Item not found' })
  @ApiResponse({
    status: 409,
    description: 'Blocked by active bookings or open requests',
  })
  async deleteBusinessItem(@Param('itemId') itemId: string) {
    await this.rentalsService.softDeleteBusinessRentalItem(itemId);
    return { success: true };
  }

  @Get('client/requests')
  @ApiOperation({ summary: 'List rental requests for the current client' })
  @ApiResponse({ status: 200, description: 'Requests returned' })
  @ApiResponse({ status: 403, description: 'Not a client user' })
  async getClientRequests() {
    const requests = await this.rentalsService.getClientRentalRequests();
    return { success: true, data: { requests } };
  }

  @Get('client/bookings')
  @ApiOperation({ summary: 'List rental bookings for the current client' })
  @ApiResponse({ status: 200, description: 'Bookings returned' })
  @ApiResponse({ status: 403, description: 'Not a client user' })
  async getClientBookings() {
    const bookings = await this.rentalsService.getClientRentalBookings();
    return { success: true, data: { bookings } };
  }

  @Get('bookings/:id/payment-status')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get payment status for a proposed rental booking (client)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Payment status returned' })
  async getBookingPaymentStatus(@Param('id') bookingId: string) {
    const data = await this.rentalsService.getBookingPaymentStatus(bookingId);
    return { success: true, data };
  }

  @Post('bookings/:id/retry-payment')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Retry payment for a proposed rental booking (Stripe Checkout/PaymentSheet, mobile money, or wallet)',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: RetryRentalBookingPaymentDto, required: false })
  @ApiResponse({
    status: 200,
    description:
      'Payment retried (checkout_url or payment_intent_client_secret for Stripe), pending mobile money, or booking confirmed via wallet',
  })
  async retryBookingPayment(
    @Param('id') bookingId: string,
    @Body() body?: RetryRentalBookingPaymentDto
  ) {
    return this.rentalsService.retryBookingPayment(bookingId, body);
  }

  @Get('requests/:id/inspection-policy')
  @ApiOperation({ summary: 'Whether this client request would use a condition report' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Policy version, or null for the start-PIN flow' })
  @ApiResponse({
    status: 404,
    description: 'Missing, unauthorized, or malformed request id',
  })
  async getRequestInspectionPolicy(@Param('id', requestPolicyIdPipe) requestId: string) {
    const inspection_policy_version = await this.rentalsService.getRequestInspectionPolicy(requestId);
    return { success: true, inspection_policy_version };
  }

  @Post('requests')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a rental request (client)' })
  @ApiResponse({ status: 201, description: 'Request created' })
  async createRequest(@Body() dto: CreateRentalRequestDto) {
    const phoneUser = await this.hasuraUserService.getUser();
    await this.phoneRequired?.assertHasPhoneNumber(phoneUser.id, 'purchase');
    return this.rentalsService.createRentalRequest(dto);
  }

  @Patch('requests/:id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Modify a pending rental request (client)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: UpdateRentalRequestDto })
  @ApiResponse({ status: 200, description: 'Request updated' })
  @ApiResponse({ status: 404, description: 'Feature off or request missing' })
  @ApiResponse({
    status: 409,
    description:
      'Stale version, closed window, no longer pending, or PRICE_CONFIRM_REQUIRED when the re-quote is higher than the confirmed total',
  })
  async modifyRequest(@Param('id') requestId: string, @Body() dto: UpdateRentalRequestDto) {
    return this.rentalsService.modifyRentalRequest(requestId, dto);
  }

  @Post('requests/:id/respond')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Respond to rental request (business)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: RespondRentalRequestDto })
  @ApiResponse({ status: 200, description: 'Response recorded' })
  async respond(
    @Param('id') requestId: string,
    @Body() dto: RespondRentalRequestDto
  ) {
    return this.rentalsService.respondToRentalRequest(requestId, dto);
  }

  @Post('requests/:id/price-change-seen')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Renter has seen the new rental price' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Price notice acknowledged' })
  @ApiResponse({ status: 403, description: 'Only the renter can confirm the price' })
  @ApiResponse({ status: 404, description: 'Request not found' })
  async priceChangeSeen(@Param('id') requestId: string) {
    return this.rentalsService.markRentalPriceChangeSeen(requestId);
  }

  @Post('requests/:id/dismiss-expiry-notice')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Dismiss the dashboard "Request expired" notice (business)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Notice dismissed; it no longer appears on the dashboard' })
  @ApiResponse({ status: 403, description: 'Business profile required' })
  @ApiResponse({ status: 404, description: 'No expired request of this business with that id' })
  async dismissExpiryNotice(@Param('id') requestId: string) {
    return this.rentalsService.dismissRentalExpiryNotice(requestId);
  }

  @Post('requests/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Cancel own rental request (client): pending, or available before confirming',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Request cancelled' })
  @ApiResponse({ status: 400, description: 'Request cannot be cancelled' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Request not found' })
  async cancelClientRequest(@Param('id') requestId: string) {
    return this.rentalsService.cancelClientRentalRequest(requestId);
  }

  @Post('bookings')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Book from an available request (client)' })
  @ApiResponse({ status: 201, description: 'Booking created' })
  async createBooking(@Body() dto: CreateRentalBookingDto) {
    const phoneUser = await this.hasuraUserService.getUser();
    await this.phoneRequired?.assertHasPhoneNumber(phoneUser.id, 'purchase');
    return this.rentalsService.createRentalBooking(dto);
  }

  @Post('bookings/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Cancel a reserved or confirmed booking before start, free of charge (client or business)',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Cancelled (hold released / authorization voided)' })
  @ApiResponse({ status: 400, description: 'Booking already started or not cancellable' })
  async cancelBooking(@Param('id') bookingId: string) {
    return this.rentalsService.cancelRentalBooking(bookingId);
  }

  @Post('bookings/:id/pickup-payment')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Collect the contract amount at pickup for a reserved booking (business): wallet debit or mobile money push',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({
    status: 200,
    description:
      'Payment collected (confirmed: true) or mobile money push sent (paymentPending: true)',
  })
  @ApiResponse({ status: 400, description: 'Booking is not reserved' })
  async initiatePickupPayment(@Param('id') bookingId: string) {
    return this.rentalsService.initiateRentalPickupPayment(bookingId);
  }

  @Post('bookings/:id/start')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Renter starts the rental from the pickup day. Pays Mobile Money if it is still due, then marks the booking started.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Started, already started, or Mobile Money pending' })
  @ApiResponse({ status: 403, description: 'Only the renter' })
  @ApiResponse({ status: 404, description: 'Not the renter of this booking' })
  @ApiResponse({ status: 409, description: 'RENTAL_START_WINDOW or pickup not accepted' })
  async startRental(@Param('id') bookingId: string, @Body() body?: StartRentalDto) {
    return this.rentalsService.startRental(bookingId, body?.stripe_payment_method);
  }

  @Post('bookings/:id/accept-and-start')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Renter accepts the current pickup report, pays if the contract is due at pickup, and starts an inspected booking',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: AcceptAndStartRentalDto })
  @ApiResponse({ status: 200, description: 'Accepted. started or paymentPending' })
  @ApiResponse({ status: 400, description: 'RENTAL_ACCEPT_START_NOT_ENROLLED' })
  @ApiResponse({ status: 403, description: 'Only the renter' })
  @ApiResponse({ status: 404, description: 'Not the renter of this booking' })
  @ApiResponse({ status: 409, description: 'RENTAL_ACCEPT_START_CONFLICT' })
  @ApiResponse({ status: 426, description: 'Not used on this route' })
  async acceptAndStart(
    @Param('id') bookingId: string,
    @Body() body: AcceptAndStartRentalDto
  ) {
    return this.rentalsService.acceptAndStartRental(bookingId, body.versionId, body.stripe_payment_method);
  }

  @Post('bookings/:id/item-not-collected')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Business says the renter did not collect the item. Support is told. The booking is unchanged.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Support told, or alreadyReported on a repeat' })
  @ApiResponse({ status: 403, description: 'Only the business' })
  @ApiResponse({ status: 409, description: 'Booking is not waiting for pickup' })
  reportItemNotCollected(@Param('id') bookingId: string) {
    return this.rentalsService.reportItemNotCollected(bookingId);
  }

  @Post('bookings/:id/report-not-received')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Renter reports the item was not received. Notifies support and the business. Does not change the booking.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Report stored. alreadyReported on a repeat.' })
  @ApiResponse({ status: 403, description: 'Only the renter' })
  @ApiResponse({ status: 404, description: 'Not the renter of this booking' })
  @ApiResponse({
    status: 409,
    description: 'RENTAL_NOT_RECEIVED_NOT_INSPECTED or RENTAL_NOT_RECEIVED_WINDOW_CLOSED',
  })
  reportNotReceived(@Param('id') bookingId: string) {
    return this.notReceived.report(bookingId);
  }

  @Post('bookings/:id/report-returned')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Renter reports the item was handed back. Notifies the business. Does not change status or the deposit.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Report stored. alreadyReported on a repeat.' })
  @ApiResponse({ status: 403, description: 'Only the renter' })
  @ApiResponse({ status: 404, description: 'Not the renter, or the flag is off' })
  @ApiResponse({
    status: 409,
    description:
      'RENTAL_RETURN_REPORT_NOT_OUT, RENTAL_RETURN_REPORT_NOT_STARTED, or RENTAL_RETURN_ALREADY_CONFIRMED',
  })
  reportReturned(@Param('id') bookingId: string) {
    return this.renterReturns.report(bookingId);
  }

  @Post('bookings/:id/decline-condition')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  @ApiOperation({ summary: 'Renter declines the pickup condition and cancels before start' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: DeclineConditionDto })
  @ApiResponse({ status: 200, description: 'Booking cancelled, or the same decline returned again' })
  @ApiResponse({ status: 403, description: 'Only the renter can decline' })
  @ApiResponse({ status: 404, description: 'Flag off or booking missing' })
  @ApiResponse({ status: 409, description: 'Start, cancel, or a newer condition report won' })
  declineCondition(@Param('id', ParseUUIDPipe) bookingId: string, @Body() body: DeclineConditionDto) {
    return this.pickupDecline.decline(bookingId, body);
  }

  @Post('bookings/:id/decline-photos/presign')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  @ApiOperation({ summary: 'Presign a private condition-decline photo' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: DeclinePhotoPresignDto })
  @ApiResponse({ status: 200, description: 'Upload URL returned' })
  presignDeclinePhoto(@Param('id', ParseUUIDPipe) bookingId: string, @Body() body: DeclinePhotoPresignDto) {
    return this.conditionPhotos.presign(bookingId, body);
  }

  @Post('bookings/:id/decline-photos/:photoId/finalize')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Store a private condition-decline photo' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiParam({ name: 'photoId', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Photo is ready' })
  finalizeDeclinePhoto(
    @Param('id', ParseUUIDPipe) bookingId: string,
    @Param('photoId', ParseUUIDPipe) photoId: string
  ) {
    return this.conditionPhotos.finalize(bookingId, photoId);
  }

  @Public()
  @Get('listings/:listingId/condition-photos')
  @ApiOperation({ summary: 'Public condition photos for an opted-in listing' })
  @ApiParam({ name: 'listingId', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Short-lived photo URLs' })
  @ApiResponse({ status: 404, description: 'Flag off, not public, or baseline incomplete' })
  conditionPhotosForListing(@Param('listingId', ParseUUIDPipe) listingId: string) {
    return this.conditionPhotos.forListing(listingId);
  }

  @Get('bookings/:id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get booking detail for current viewer (client or business)',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({
    status: 200,
    description: '{ success: true, data: { booking: { ... } } }',
  })
  @ApiResponse({ status: 404, description: 'Booking not found (or not visible)' })
  async getBooking(@Param('id') bookingId: string) {
    const booking = await this.pickupDecline.decorateBooking(
      await this.rentalsService.getBookingDetailForViewer(bookingId)
    );
    const report = await this.notReceived.findForBooking(bookingId);
    const returnPlace = await this.renterReturns.placeFor(bookingId);
    return {
      success: true,
      data: {
        booking: {
          ...booking,
          not_received_report: report
            ? { id: report.id, reported_at: report.reported_at }
            : null,
          return_place: returnPlace,
        },
      },
    };
  }

  @Get('bookings/:id/start-pin')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Retired. Old apps get 409 Update the app to start this rental' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'PIN returned' })
  async getStartPin(@Param('id') bookingId: string) {
    return this.rentalsService.getStartPinForClient(bookingId);
  }

  @Post('bookings/:id/verify-start-pin')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Retired. Old apps get 409 Update the app to start this rental' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: VerifyRentalStartPinDto })
  @ApiResponse({ status: 200, description: 'Rental started' })
  async verifyStartPin(
    @Param('id') bookingId: string,
    @Body() body: VerifyRentalStartPinDto
  ) {
    return this.rentalsService.verifyRentalStartPin(bookingId, body);
  }

  @Post('bookings/:id/messages/start-pin')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Retired. Old apps get 409 Update the app to start this rental',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 201, description: 'PIN shared as structured message' })
  async shareStartPin(@Param('id') bookingId: string) {
    try {
      const message = await this.rentalStartPinShare.shareStartPin(bookingId);
      return { success: true, message };
    } catch (error: any) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        { success: false, error: error.message || 'Internal server error' },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  @Get('bookings/:id/messages/active-start-pin')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Retired. Old apps get 409 Update the app to start this rental',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Active PIN or null' })
  async getActiveStartPin(@Param('id') bookingId: string) {
    try {
      const activePin =
        await this.rentalStartPinShare.getActiveStartPinForBusiness(bookingId);
      return { success: true, activePin };
    } catch (error: any) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        { success: false, error: error.message || 'Internal server error' },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  @Post('bookings/:id/start-overwrite-code')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Retired. Old apps get 409 Update the app to start this rental',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 403, description: 'Business cannot start a rental alone' })
  async generateOverwrite(@Param('id') bookingId: string) {
    return this.rentalsService.generateStartOverwriteCode(bookingId);
  }

  @Post('bookings/:id/confirm-return')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Confirm return (business). Allowed while active (early) or awaiting_return.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: ConfirmRentalReturnDto, required: false })
  @ApiResponse({ status: 200, description: 'Completed and settled (or overtime pending)' })
  async confirmReturn(
    @Param('id') bookingId: string,
    @Body() body: ConfirmRentalReturnDto
  ) {
    return this.rentalsService.confirmRentalReturn(
      bookingId,
      body?.actualEndAt
    );
  }

  @Get('bookings/:id/messages')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'List messages for a rental booking (client and business)',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, description: '{ success: true, messages: [...] }' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Booking not found' })
  async getBookingMessages(@Param('id') bookingId: string) {
    try {
      const messages = await this.rentalBookingMessaging.getMessages(bookingId);
      return { success: true, messages };
    } catch (error: any) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        { success: false, error: error.message || 'Internal server error' },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  @Get('bookings/:id/messages/unread-count')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Count unread messages from the other party on a rental booking',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, description: '{ success: true, unreadCount: number }' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Booking not found' })
  async getBookingUnreadCount(@Param('id') bookingId: string) {
    try {
      const unreadCount = await this.rentalBookingMessaging.getUnreadCount(bookingId);
      return { success: true, unreadCount };
    } catch (error: any) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        { success: false, error: error.message || 'Internal server error' },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  @Post('bookings/:id/messages')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Post a message on a rental booking thread' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['message'],
      properties: {
        message: { type: 'string' },
        mentionedUserId: { type: 'string', format: 'uuid', nullable: true },
      },
    },
  })
  @ApiResponse({ status: 201, description: '{ success: true, message: {...} }' })
  async createBookingMessage(
    @Param('id') bookingId: string,
    @Body() body: { message: string; mentionedUserId?: string }
  ) {
    try {
      const message = await this.rentalBookingMessaging.createMessage(
        bookingId,
        body.message,
        body.mentionedUserId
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

  @Get('bookings/:id/mentionable-participants')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Participants the current user may @mention on this booking',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, description: '{ success: true, participants: [...] }' })
  async getBookingMentionableParticipants(@Param('id') bookingId: string) {
    try {
      const participants =
        await this.rentalBookingMessaging.getMentionableParticipants(bookingId);
      return { success: true, participants };
    } catch (error: any) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        { success: false, error: error.message || 'Internal server error' },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  @Post('bookings/:id/messages/read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark rental booking messages as read up to a message' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['lastReadMessageId'],
      properties: {
        lastReadMessageId: { type: 'string', format: 'uuid' },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Read receipts recorded' })
  async markBookingMessagesRead(
    @Param('id') bookingId: string,
    @Body() body: { lastReadMessageId: string }
  ) {
    try {
      await this.rentalBookingMessaging.markMessagesRead(
        bookingId,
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
}
