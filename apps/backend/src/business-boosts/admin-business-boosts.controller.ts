import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AdminAuthGuard } from '../admin/admin-auth.guard';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { HasuraUserService } from '../hasura/hasura-user.service';
import { RequirePermissions } from '../rbac/permissions.decorator';
import { PlatformPermissions } from '../rbac/platform-permissions';
import { BoostMetaService } from './boost-meta.service';
import { BoostOpsService } from './boost-ops.service';
import { BoostPaymentService } from './boost-payment.service';
import { ApproveBoostDto, RejectBoostDto } from './dto/boost-creative.dto';

// Partial index idx_business_boosts_live_status (status, updated_at).
const OPS_QUEUE_GQL = `
  query BoostOpsQueue($limit: Int!) {
    business_boosts(
      where: { status: { _in: ["paid", "in_review", "submitted", "in_meta_review", "active"] } }
      order_by: [{ updated_at: asc }]
      limit: $limit
    ) {
      id status business_id business_location_id package_id currency ad_budget_amount fee_amount total_amount
      meta_spend_cad meta_spend_to_date_cad paid_at approved_at submitted_at meta_effective_status
      rejection_reason ops_notes meta_campaign_id updated_at
      business { name }
      business_location { name }
    }
  }
`;

/** Ops view of boosts. Approving creates PAUSED Meta objects; nothing here activates an ad. */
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
    private readonly users: HasuraUserService
  ) {}

  @Get('queue')
  @ApiOperation({ summary: 'Boosts waiting on ops or live on Meta (oldest first)' })
  async queue() {
    const res = await this.hasura.executeQuery<{ business_boosts: unknown[] }>(OPS_QUEUE_GQL, { limit: 100 });
    return { success: true, data: res?.business_boosts ?? [], meta_client: this.boostMeta.clientKind };
  }

  @Post(':id/approve')
  @ApiOperation({ summary: 'Ops approval: create the PAUSED Meta campaign/ad set/ads for a paid boost in review' })
  async approve(@Param('id', new ParseUUIDPipe()) id: string, @Body() dto: ApproveBoostDto) {
    const admin = await this.users.getUser();
    const data = await this.boostOps.approve({ boostId: id, adminUserId: admin.id as string, notes: dto.notes, overridePolicy: dto.overridePolicy });
    return { success: true, data, meta_client: this.boostMeta.clientKind };
  }

  @Post(':id/reject')
  @ApiOperation({ summary: 'Ops rejection with a reason (refund follows the payment flow)' })
  async reject(@Param('id', new ParseUUIDPipe()) id: string, @Body() dto: RejectBoostDto) {
    const admin = await this.users.getUser();
    return { success: true, data: await this.boostOps.reject({ boostId: id, adminUserId: admin.id as string, reason: dto.reason }) };
  }

  /** Starts real ad spend on Meta. Only for paid, ops-approved boosts whose PAUSED objects exist. */
  @Post(':id/activate')
  @ApiOperation({ summary: 'Turn a submitted boost ACTIVE on Meta (starts real spend after Meta review)' })
  async activate(@Param('id', new ParseUUIDPipe()) id: string) {
    return { success: true, data: await this.boostPayments.activate(id) };
  }

  @Post(':id/pause')
  @ApiOperation({ summary: 'Pause the boost campaign on Meta' })
  async pause(@Param('id', new ParseUUIDPipe()) id: string) {
    await this.boostMeta.pause(id);
    return { success: true };
  }
}
