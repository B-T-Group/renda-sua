import { Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AdminAuthGuard } from '../admin/admin-auth.guard';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { RequirePermissions } from '../rbac/permissions.decorator';
import { PlatformPermissions } from '../rbac/platform-permissions';
import { BoostMetaService } from './boost-meta.service';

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

/** Ops view of boosts. Pausing only reduces spend; nothing here activates an ad. */
@ApiTags('admin-business-boosts')
@Controller('admin/business-boosts')
@UseGuards(AdminAuthGuard)
@RequirePermissions(PlatformPermissions.MANAGE_BUSINESSES)
@ApiBearerAuth()
export class AdminBusinessBoostsController {
  constructor(
    private readonly hasura: HasuraSystemService,
    private readonly boostMeta: BoostMetaService
  ) {}

  @Get('queue')
  @ApiOperation({ summary: 'Boosts waiting on ops or live on Meta (oldest first)' })
  async queue() {
    const res = await this.hasura.executeQuery<{ business_boosts: unknown[] }>(OPS_QUEUE_GQL, { limit: 100 });
    return { success: true, data: res?.business_boosts ?? [], meta_client: this.boostMeta.clientKind };
  }

  @Post(':id/pause')
  @ApiOperation({ summary: 'Pause the boost campaign on Meta' })
  async pause(@Param('id', new ParseUUIDPipe()) id: string) {
    await this.boostMeta.pause(id);
    return { success: true };
  }
}
