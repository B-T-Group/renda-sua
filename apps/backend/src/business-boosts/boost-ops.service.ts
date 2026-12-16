import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { BoostMetaService } from './boost-meta.service';
import { BusinessBoostsService } from './business-boosts.service';

const OPS_BOOST_GQL = `
  query BoostForOps($id: uuid!) {
    business_boosts_by_pk(id: $id) {
      id status approved_at
      creatives(where: { is_selected: { _eq: true } }) { id policy_status }
    }
  }
`;

const APPROVE_GQL = `
  mutation ApproveBoost($id: uuid!, $set: business_boosts_set_input!) {
    update_business_boosts(where: { id: { _eq: $id }, status: { _eq: "in_review" } }, _set: $set) { affected_rows }
  }
`;

const OVERRIDE_POLICY_GQL = `
  mutation OverrideBoostCreativePolicy($ids: [uuid!]!, $note: jsonb!) {
    update_business_boost_creatives(where: { id: { _in: $ids } }, _set: { policy_status: "passed" }, _append: { policy_check: $note }) { affected_rows }
  }
`;

/**
 * Ops approval: the human gate between a paid boost and Meta. Approving creates PAUSED Meta
 * objects only (BoostMetaService); it never turns an ad on.
 */
@Injectable()
export class BoostOpsService {
  private readonly logger = new Logger(BoostOpsService.name);

  constructor(
    private readonly hasura: HasuraSystemService,
    private readonly boosts: BusinessBoostsService,
    private readonly boostMeta: BoostMetaService
  ) {}

  async approve(params: { boostId: string; adminUserId: string; notes?: string; overridePolicy?: boolean }) {
    const res = await this.hasura.executeQuery<{
      business_boosts_by_pk: { id: string; status: string; approved_at: string | null; creatives: Array<{ id: string; policy_status: string }> } | null;
    }>(OPS_BOOST_GQL, { id: params.boostId });
    const boost = res?.business_boosts_by_pk;
    if (!boost) throw new BadRequestException('Boost not found');
    if (boost.status !== 'in_review') throw new BadRequestException(`Boost is ${boost.status}, not in review`);
    if (boost.creatives.length === 0) throw new BadRequestException('The business has not picked a creative');
    const flagged = boost.creatives.filter((c) => c.policy_status !== 'passed');
    if (flagged.length > 0) {
      if (!params.overridePolicy) {
        throw new BadRequestException('A selected creative is flagged by the policy check; fix it or approve with overridePolicy');
      }
      await this.hasura.executeMutation(OVERRIDE_POLICY_GQL, {
        ids: flagged.map((c) => c.id),
        note: { ops_override: { by: params.adminUserId, at: new Date().toISOString() } },
      });
    }
    if (!boost.approved_at) {
      await this.hasura.executeMutation(APPROVE_GQL, {
        id: boost.id,
        set: {
          approved_at: new Date().toISOString(),
          approved_by_user_id: params.adminUserId,
          ...(params.notes ? { ops_notes: params.notes.slice(0, 2000) } : {}),
        },
      });
    }
    // Retry-safe: submitToMeta resumes from saved Meta ids.
    const meta = await this.boostMeta.submitToMeta(boost.id);
    this.logger.log(`Boost ${boost.id} approved by ${params.adminUserId}; PAUSED on Meta`);
    return meta;
  }

  async reject(params: { boostId: string; adminUserId: string; reason: string }) {
    const reason = params.reason.trim().slice(0, 1000);
    if (!reason) throw new BadRequestException('A reason is required');
    const ok = await this.boosts.transition(
      params.boostId,
      'rejected',
      { rejection_reason: reason, approved_by_user_id: params.adminUserId },
      'in_review'
    );
    if (!ok) throw new BadRequestException('Boost is not in review');
    return { rejected: true };
  }
}
