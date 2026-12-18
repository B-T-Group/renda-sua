import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AdminAuthGuard } from '../admin/admin-auth.guard';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { HasuraUserService } from '../hasura/hasura-user.service';
import { RequirePermissions } from '../rbac/permissions.decorator';
import { PlatformPermissions } from '../rbac/platform-permissions';
import { BoostLifecycleService } from './boost-lifecycle.service';
import { BoostMetaService } from './boost-meta.service';
import { isBusinessBoostStatus } from './business-boost-status';
import { BoostOpsService } from './boost-ops.service';
import { BoostPaymentService } from './boost-payment.service';
import { ApproveBoostDto, RejectBoostDto } from './dto/boost-ops.dto';

// Partial index idx_business_boosts_live_status (status, updated_at).
/** Default ops queue: waiting on ops or live on Meta, including paused boosts. */
export const ADMIN_BOOST_QUEUE_DEFAULT_STATUSES = ['paid', 'in_review', 'submitted', 'in_meta_review', 'active', 'paused'];

/**
 * Queue statuses from the query: `status` (comma-separated or repeated, e.g. status=paused,completed)
 * replaces the default list; `includeCompleted=true` adds completed boosts (for their stats).
 */
export function adminBoostQueueStatuses(status?: string | string[], includeCompleted?: string): string[] {
  const requested = (Array.isArray(status) ? status : status ? [status] : [])
    .flatMap((s) => String(s).split(','))
    .map((s) => s.trim())
    .filter(Boolean);
  for (const s of requested) {
    if (!isBusinessBoostStatus(s)) throw new BadRequestException(`Unknown boost status: ${s}`);
  }
  const statuses = requested.length ? [...new Set(requested)] : [...ADMIN_BOOST_QUEUE_DEFAULT_STATUSES];
  if (['true', '1', 'yes'].includes(String(includeCompleted ?? '').toLowerCase()) && !statuses.includes('completed')) {
    statuses.push('completed');
  }
  return statuses;
}

// Partial index idx_business_boosts_live_status (status, updated_at) for live statuses.
const OPS_QUEUE_GQL = `
  query BoostOpsQueue($statuses: [String!]!, $limit: Int!) {
    business_boosts(
      where: { status: { _in: $statuses } }
      order_by: [{ updated_at: asc }]
      limit: $limit
    ) {
      id status business_id business_location_id package_id currency ad_budget_amount fee_amount total_amount
      meta_spend_cad meta_spend_to_date_cad duration_days paid_at approved_at submitted_at activated_at
      starts_at ends_at paused_at paused_by completed_at meta_effective_status
      rejection_reason ops_notes meta_campaign_id updated_at
      business { name }
      business_location { name }
    }
  }
`;

/**
 * Ops view of boosts. Approving creates the Meta objects, starts them (ACTIVE) and moves the boost
 * straight to in_meta_review; Meta starts delivery by itself once it approves the ad.
 */
@ApiTags('admin-business-boosts')
@Controller('admin/business-boosts')
@UseGuards(AdminAuthGuard)
@RequirePermissions(PlatformPermissions.MANAGE_BUSINESSES)
@ApiBearerAuth()
export class AdminBusinessBoostsController {
  constructor(
    private readonly hasura: HasuraSystemService,
    private readonly boostMeta: BoostMetaService,
    private readonly boostOps: BoostOpsService,
    private readonly boostPayments: BoostPaymentService,
    private readonly users: HasuraUserService,
    private readonly boostLifecycle: BoostLifecycleService
  ) {}

  @Get('queue')
  @ApiOperation({
    summary:
      'Boosts waiting on ops or live on Meta, including paused (oldest first). ?status=paused,completed filters; ?includeCompleted=true adds completed boosts',
  })
  async queue(@Query('status') status?: string | string[], @Query('includeCompleted') includeCompleted?: string) {
    const statuses = adminBoostQueueStatuses(status, includeCompleted);
    const res = await this.hasura.executeQuery<{ business_boosts: unknown[] }>(OPS_QUEUE_GQL, { statuses, limit: 100 });
    return { success: true, data: res?.business_boosts ?? [], meta_client: this.boostMeta.clientKind };
  }

  @Post(':id/approve')
  @ApiOperation({ summary: 'Ops approval: create the catalog ad (product set, campaign, ad set, ad), start it (ACTIVE, schedule now+5 min … +duration) and move the boost to in_meta_review' })
  async approve(@Param('id', new ParseUUIDPipe()) id: string, @Body() dto: ApproveBoostDto) {
    const admin = await this.users.getUser();
    const data = await this.boostOps.approve({ boostId: id, adminUserId: admin.id as string, notes: dto.notes });
    return { success: true, data, meta_client: this.boostMeta.clientKind };
  }

  @Post(':id/reject')
  @ApiOperation({ summary: 'Ops rejection with a reason (refund follows the payment flow)' })
  async reject(@Param('id', new ParseUUIDPipe()) id: string, @Body() dto: RejectBoostDto) {
    const admin = await this.users.getUser();
    return { success: true, data: await this.boostOps.reject({ boostId: id, adminUserId: admin.id as string, reason: dto.reason }) };
  }

  /** Legacy: kept for boosts approved before auto-start and still sitting in `submitted`. */
  @Post(':id/activate')
  @ApiOperation({ summary: 'Legacy: turn a submitted boost ACTIVE on Meta (approval now starts boosts itself)' })
  async activate(@Param('id', new ParseUUIDPipe()) id: string) {
    return { success: true, data: await this.boostPayments.activate(id) };
  }

  @Post(':id/pause')
  @ApiOperation({ summary: 'Pause the boost campaign on Meta and move an in_meta_review / active boost to paused (paused_by superuser); other statuses keep the Meta-only pause' })
  async pause(@Param('id', new ParseUUIDPipe()) id: string) {
    return { success: true, data: await this.boostLifecycle.adminPause(id) };
  }

  @Post(':id/resume')
  @ApiOperation({ summary: 'Resume a paused boost while its budget is not spent: end = now + duration, ACTIVE on Meta, back to active (400 once the budget is spent)' })
  async resume(@Param('id', new ParseUUIDPipe()) id: string) {
    return { success: true, data: await this.boostLifecycle.resume({ boostId: id }) };
  }
}
