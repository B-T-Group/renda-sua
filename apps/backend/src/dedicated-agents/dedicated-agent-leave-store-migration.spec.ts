import { readFileSync } from 'fs';
import { join } from 'path';
import { DEDICATED_LEFT_BUSINESS_MESSAGE_TYPE } from './dedicated-assignments.service';
import { DEDICATED_REMOVED_CAUSES } from './dedicated-agents.constants';

const DIR = join(__dirname, '../../../hasura/migrations/Rendasua/20261129220000_dedicated_agent_leave_store');
const up = readFileSync(join(DIR, 'up.sql'), 'utf8');
const down = readFileSync(join(DIR, 'down.sql'), 'utf8');

describe('20261129220000_dedicated_agent_leave_store', () => {
  it('adds a nullable removed_cause checked to agent | business | admin', () => {
    expect(up).toMatch(/ADD COLUMN IF NOT EXISTS removed_cause text/);
    for (const cause of DEDICATED_REMOVED_CAUSES) {
      expect(up).toContain(`'${cause}'`);
    }
    expect(up).not.toMatch(/removed_cause IS NOT NULL/);
    expect(up).not.toContain("'superuser'");
    expect(down).toContain('DROP COLUMN IF EXISTS removed_cause');
  });

  it('backfills agent, then admin (platform role), then business owner or delegate; unclear rows stay null', () => {
    const agentAt = up.indexOf("SET removed_cause = 'agent'");
    const adminAt = up.indexOf("SET removed_cause = 'admin'");
    const businessAt = up.indexOf("SET removed_cause = 'business'");
    expect(agentAt).toBeGreaterThan(0);
    expect(adminAt).toBeGreaterThan(agentAt);
    expect(businessAt).toBeGreaterThan(adminAt);
    expect(up).toMatch(/ag\.user_id = a\.removed_by_user_id/);
    expect(up).toMatch(/FROM public\.user_roles ur/);
    expect(up).toMatch(/b\.user_id = a\.removed_by_user_id/);
    expect(up).toMatch(/FROM public\.location_delegations ld/);
  });

  it('seeds the leave notice type idempotently, and down never drops a type still in use', () => {
    expect(up).toContain(`('${DEDICATED_LEFT_BUSINESS_MESSAGE_TYPE}',`);
    expect(up).toMatch(/ON CONFLICT \(id\) DO NOTHING/);
    expect(down).toContain(`'${DEDICATED_LEFT_BUSINESS_MESSAGE_TYPE}'`);
    expect(down).toMatch(/NOT EXISTS \(SELECT 1 FROM public\.user_messages u WHERE u\.message_type = m\.id\)/);
  });
});
