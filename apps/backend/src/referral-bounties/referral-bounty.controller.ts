import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put, Query, UseGuards, UsePipes, ValidationPipe } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AdminAuthGuard } from '../admin/admin-auth.guard';
import { AuthGuard } from '../auth/auth.guard';
import { HasuraUserService } from '../hasura/hasura-user.service';
import { RequirePermissions } from '../rbac/permissions.decorator';
import { PlatformPermissions } from '../rbac/platform-permissions';
import { CampaignDto, ReviewDto } from './referral-bounty.dto';
import { BOUNTY_PERSONAS } from './referral-bounty.policy';
import { ReferralBountyService } from './referral-bounty.service';

@ApiTags('admin-referral-bounties')
@Controller('admin/referral-bounties')
@UseGuards(AdminAuthGuard)
@RequirePermissions(PlatformPermissions.PAYMENT_PROGRAMS)
@ApiBearerAuth()
@UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
export class ReferralBountyAdminController {
  constructor(private readonly service: ReferralBountyService, private readonly users: HasuraUserService) {}

  private async actor(): Promise<string> {
    return (await this.users.getUser()).id;
  }

  @Get()
  @ApiOperation({ summary: 'List referral bonus campaigns' })
  list() { return this.service.list(); }

  @Get('setup')
  @ApiOperation({ summary: 'Eligible markets and default copy' })
  setup() { return this.service.setup(); }

  @Get('audience')
  @ApiOperation({ summary: 'Estimated reach' })
  audience(@Query('countryCode') countryCode = '', @Query('personas') personas = '') {
    const wanted = String(personas).split(',');
    return this.service.audience(String(countryCode).toUpperCase(), BOUNTY_PERSONAS.filter((p) => wanted.includes(p)));
  }

  @Post()
  async create(@Body() dto: CampaignDto) { return this.service.create(dto, await this.actor()); }

  @Get(':id')
  detail(@Param('id', ParseUUIDPipe) id: string) { return this.service.detail(id); }

  @Put(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CampaignDto) { return this.service.update(id, dto); }

  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string) { return this.service.remove(id); }

  @Post(':id/launch')
  async launch(@Param('id', ParseUUIDPipe) id: string) { return this.service.launch(id, await this.actor()); }

  @Post(':id/stop')
  stop(@Param('id', ParseUUIDPipe) id: string) { return this.service.stop(id); }

  @Get(':id/referrals/:businessId')
  @ApiOperation({ summary: 'Business details and first items for reviewing one referral' })
  reviewDetail(@Param('id', ParseUUIDPipe) id: string, @Param('businessId', ParseUUIDPipe) businessId: string) {
    return this.service.reviewDetail(id, businessId);
  }

  @Get(':id/referrals/:businessId/items')
  @ApiOperation({ summary: 'More items of a referred business' })
  reviewItems(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('businessId', ParseUUIDPipe) businessId: string,
    @Query('offset') offset?: string
  ) {
    return this.service.reviewItems(id, businessId, offset);
  }

  @Post(':id/referrals/:businessId/review')
  async review(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('businessId', ParseUUIDPipe) businessId: string,
    @Body() dto: ReviewDto
  ) {
    return this.service.review(id, businessId, dto.decision === 'approve', dto.reason, await this.actor(), dto.reasonCodes ?? []);
  }
}

@ApiTags('referral-bounties')
@Controller('referral-bounties')
@UseGuards(AuthGuard)
@ApiBearerAuth()
export class ReferralBountyController {
  constructor(private readonly service: ReferralBountyService, private readonly users: HasuraUserService) {}

  @Get('active')
  @ApiOperation({ summary: 'Live referral bonus campaign for the current user' })
  async active() { return this.service.active((await this.users.getUser()).id); }

  @Get('history')
  @ApiOperation({ summary: 'The current user’s referral code, live campaign and past campaigns' })
  async history(@Query('limit') limit?: string, @Query('offset') offset?: string) {
    return this.service.history((await this.users.getUser()).id, limit, offset);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Campaign terms and the current user’s referrals' })
  async get(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.forUser(id, (await this.users.getUser()).id);
  }
}
