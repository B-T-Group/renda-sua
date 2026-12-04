import type { Tool } from '@aws-sdk/client-bedrock-runtime';
import { Logger } from '@nestjs/common';
import { AdminPlatformMetricsService } from '../admin/admin-platform-metrics.service';
import {
  AGENTS_BY_IDS_QUERY,
  MARKETS_QUERY,
  buildDeliveryAgentsQuery,
  buildReferredBusinessesQuery,
  buildSummaryQuery,
} from '../admin/admin-performance.queries';
import type { TopAgentMetric } from '../admin/dto/admin-performance-query.dto';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { andWhere } from '../rbac/geo-scope.util';
import { GeoScopeService } from '../rbac/geo-scope.service';
import { PlatformPermissions } from '../rbac/platform-permissions';
import type {
  AssistantIdentity,
  AssistantToolResult,
} from './assistant.types';
import {
  ADMIN_USER_LIST_TOOL,
  buildAdminUsersWhere,
  formatAdminUserListResult,
  LIST_ADMIN_USERS_QUERY,
  parseAdminUserListInput,
  type AdminUserRow,
} from './assistant-admin-users';

/**
 * Directory scope is the users.read grant only.
 * A wider manage.agents / manage.clients grant must not expand it:
 * support is global, country_admin is not, and unioning them returned every user.
 */
const ADMIN_USERS_SCOPE_KEYS = [PlatformPermissions.USERS_READ];

const ADMIN_STATS_TOOLS = new Set([
  'get_admin_growth_summary',
  'get_admin_platform_metrics',
  'get_admin_top_agents',
  'get_admin_markets',
]);

const ADMIN_TOOLS = new Set([...ADMIN_STATS_TOOLS, ADMIN_USER_LIST_TOOL]);

const PERIODS = [
  'last_7_days',
  'last_30_days',
  'last_90_days',
  'all_time',
] as const;

type AdminPeriod = (typeof PERIODS)[number];

type AggregateCount = { aggregate: { count: number } | null };

type WindowParams = { from: string; to: string; countryCode?: string };

const PAGE_SIZE = 1000;
const MAX_PAGES = 20;
const ALL_TIME_FROM = '1970-01-01T00:00:00.000Z';

/**
 * Platform-admin analytics tools for the assistant.
 * Gated by identity.canAccessPlatformStats (RBAC platform.dashboard.platform_stats).
 */
export class AssistantAdminToolsService {
  private readonly logger = new Logger(AssistantAdminToolsService.name);
  private readonly platformMetrics: AdminPlatformMetricsService;

  constructor(
    private readonly hasura: HasuraSystemService,
    private readonly geo?: GeoScopeService
  ) {
    this.platformMetrics = new AdminPlatformMetricsService(hasura);
  }

  handles(name: string): boolean {
    return ADMIN_TOOLS.has(name);
  }

  tools(identity: AssistantIdentity): Tool[] {
    const tools: Tool[] = [];
    if (identity.canAccessPlatformStats) {
      tools.push(
        growthTool(),
        platformMetricsTool(),
        topAgentsTool(),
        marketsTool()
      );
    }
    if (identity.canAccessUsersRead) tools.push(listUsersTool());
    return tools;
  }

  async run(
    name: string,
    input: Record<string, unknown>,
    identity: AssistantIdentity
  ): Promise<AssistantToolResult> {
    if (name === ADMIN_USER_LIST_TOOL) return this.listUsers(input, identity);
    if (!identity.canAccessPlatformStats) {
      return { content: 'Platform admin stats are not available for this account.' };
    }
    if (name === 'get_admin_growth_summary') return this.growthSummary(input);
    if (name === 'get_admin_platform_metrics') return this.platformOrderMetrics(input);
    if (name === 'get_admin_top_agents') return this.topAgents(input);
    if (name === 'get_admin_markets') return this.markets();
    return { content: `Unknown tool: ${name}`, handoff: true };
  }

  private async listUsers(
    input: Record<string, unknown>,
    identity: AssistantIdentity
  ): Promise<AssistantToolResult> {
    if (!identity.canAccessUsersRead) {
      return { content: 'User directory search is not available for this account.' };
    }
    if (!identity.userId || !this.geo) {
      return { content: 'User directory search is not available for this account.' };
    }
    const scope = await this.geo.scopeForUser(
      identity.userId,
      ADMIN_USERS_SCOPE_KEYS
    );
    if (!scope) {
      return { content: 'User directory search is not available for this account.' };
    }
    const params = parseAdminUserListInput(input);
    const where = andWhere(
      buildAdminUsersWhere(params),
      await this.geo.usersWhere(scope)
    );
    const offset = (params.page - 1) * params.limit;
    const result = await this.hasura.executeQuery<{
      users: AdminUserRow[];
      users_aggregate: { aggregate: { count: number } | null };
    }>(LIST_ADMIN_USERS_QUERY, {
      where,
      limit: params.limit,
      offset,
    });
    return formatAdminUserListResult({
      rows: result.users ?? [],
      total: result.users_aggregate?.aggregate?.count ?? 0,
      page: params.page,
      limit: params.limit,
      query: params.query,
    });
  }

  private async growthSummary(
    input: Record<string, unknown>
  ): Promise<AssistantToolResult> {
    const window = this.resolveWindow(input);
    const hasCountry = Boolean(window.countryCode);
    const [windowed, totals] = await Promise.all([
      this.hasura.executeQuery<GrowthAggResult>(
        buildSummaryQuery(hasCountry),
        this.windowVars(window)
      ),
      this.hasura.executeQuery<TotalsAggResult>(
        buildTotalsQuery(hasCountry),
        hasCountry ? { country: window.countryCode } : {}
      ),
    ]);
    return { content: JSON.stringify(formatGrowth(window, windowed, totals)) };
  }

  private async platformOrderMetrics(
    input: Record<string, unknown>
  ): Promise<AssistantToolResult> {
    const window = this.resolveWindow(input);
    const metrics = await this.platformMetrics.getPlatformMetrics({
      from: window.from,
      to: window.to,
      countryCode: window.countryCode,
    });
    return {
      content: JSON.stringify({
        period: window.period,
        from: window.from,
        to: window.to,
        countryCode: window.countryCode ?? null,
        ...metrics,
      }),
    };
  }

  private async topAgents(
    input: Record<string, unknown>
  ): Promise<AssistantToolResult> {
    const window = this.resolveWindow(input);
    const metric = this.resolveMetric(input.metric);
    const limit = clampLimit(input.limit);
    const agents =
      metric === 'deliveries'
        ? await this.topDeliveryAgents(window, limit)
        : await this.topReferralAgents(window, limit);
    return {
      content: JSON.stringify({
        period: window.period,
        from: window.from,
        to: window.to,
        countryCode: window.countryCode ?? null,
        metric,
        agents,
      }),
    };
  }

  private async markets(): Promise<AssistantToolResult> {
    const result = await this.hasura.executeQuery<{
      supported_country_states: Array<{ country_code: string; country_name: string }>;
    }>(MARKETS_QUERY);
    const markets = (result.supported_country_states ?? []).map((row) => ({
      countryCode: row.country_code,
      countryName: row.country_name,
    }));
    return { content: JSON.stringify({ markets }) };
  }

  private async topDeliveryAgents(
    window: WindowParams & { period: AdminPeriod },
    limit: number
  ): Promise<TopAgentRow[]> {
    const query = buildDeliveryAgentsQuery(Boolean(window.countryCode));
    const entries: TopAgentRow[] = [];
    for (let page = 0; page < MAX_PAGES; page++) {
      const result = await this.hasura.executeQuery<{ agents: DeliveryAgentRow[] }>(
        query,
        {
          ...this.windowVars(window),
          limit: PAGE_SIZE,
          offset: page * PAGE_SIZE,
        }
      );
      const agents = result.agents ?? [];
      for (const agent of agents) {
        entries.push(toTopAgent(agent, countOf(agent.orders_aggregate)));
      }
      if (agents.length < PAGE_SIZE) break;
    }
    return entries.sort((a, b) => b.count - a.count).slice(0, limit);
  }

  private async topReferralAgents(
    window: WindowParams & { period: AdminPeriod },
    limit: number
  ): Promise<TopAgentRow[]> {
    const counts = await this.aggregateReferrals(window);
    const ranked = [...counts.entries()]
      .map(([agentId, count]) => ({ agentId, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, limit);
    if (ranked.length === 0) return [];
    const agents = await this.fetchAgentsByIds(ranked.map((row) => row.agentId));
    return ranked.map((row) => {
      const agent = agents.get(row.agentId);
      return {
        agentId: row.agentId,
        agentCode: agent?.agent_code ?? null,
        firstName: agent?.user?.first_name ?? '',
        lastName: agent?.user?.last_name ?? '',
        count: row.count,
      };
    });
  }

  private async aggregateReferrals(
    window: WindowParams
  ): Promise<Map<string, number>> {
    const query = buildReferredBusinessesQuery(Boolean(window.countryCode));
    const counts = new Map<string, number>();
    for (let page = 0; page < MAX_PAGES; page++) {
      const result = await this.hasura.executeQuery<{
        businesses: Array<{ referred_by_agent_id: string }>;
      }>(query, {
        ...this.windowVars(window),
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
      });
      const rows = result.businesses ?? [];
      for (const row of rows) {
        const id = row.referred_by_agent_id;
        if (!id) continue;
        counts.set(id, (counts.get(id) ?? 0) + 1);
      }
      if (rows.length < PAGE_SIZE) return counts;
    }
    this.logger.warn('Referral aggregation hit pagination cap');
    return counts;
  }

  private async fetchAgentsByIds(
    agentIds: string[]
  ): Promise<Map<string, AgentNameRow>> {
    const result = await this.hasura.executeQuery<{ agents: AgentNameRow[] }>(
      AGENTS_BY_IDS_QUERY,
      { ids: agentIds }
    );
    return new Map((result.agents ?? []).map((row) => [row.id, row]));
  }

  private resolveWindow(
    input: Record<string, unknown>
  ): WindowParams & { period: AdminPeriod } {
    const period = resolvePeriod(input.period);
    const countryCode = optionalCountry(input.country_code ?? input.countryCode);
    const custom = customRange(input.from, input.to);
    if (custom) {
      return { period, from: custom.from, to: custom.to, countryCode };
    }
    const to = new Date();
    const from = periodStart(period, to);
    return {
      period,
      from: from.toISOString(),
      to: to.toISOString(),
      countryCode,
    };
  }

  private resolveMetric(raw: unknown): TopAgentMetric {
    return raw === 'deliveries' ? 'deliveries' : 'business_referrals';
  }

  private windowVars(window: WindowParams): Record<string, unknown> {
    const vars: Record<string, unknown> = {
      from: window.from,
      to: window.to,
    };
    if (window.countryCode) vars.country = window.countryCode;
    return vars;
  }
}

type GrowthAggResult = {
  businesses_aggregate: AggregateCount;
  clients_aggregate: AggregateCount;
  agents_aggregate: AggregateCount;
  items_aggregate: AggregateCount;
  rental_items_aggregate: AggregateCount;
};

type TotalsAggResult = {
  businesses_aggregate: AggregateCount;
  clients_aggregate: AggregateCount;
  agents_aggregate: AggregateCount;
};

type DeliveryAgentRow = AgentNameRow & {
  orders_aggregate: AggregateCount;
};

type AgentNameRow = {
  id: string;
  agent_code: string | null;
  user: { first_name: string | null; last_name: string | null } | null;
};

type TopAgentRow = {
  agentId: string;
  agentCode: string | null;
  firstName: string;
  lastName: string;
  count: number;
};

function growthTool(): Tool {
  return {
    toolSpec: {
      name: 'get_admin_growth_summary',
      description:
        'Platform admin only. Counts of businesses (merchants/sellers/stores), clients, and agents newly enrolled in a period, plus currentTotals. Use for "how many merchants/businesses/agents/clients", "new in the last week/month". For overall headcount questions use period all_time and report currentTotals. Optional country_code (ISO-2) and period: last_7_days, last_30_days, last_90_days, all_time (default last_30_days). Optional from/to ISO datetimes override the period.',
      inputSchema: {
        json: {
          type: 'object',
          properties: {
            period: { type: 'string', enum: [...PERIODS] },
            country_code: { type: 'string' },
            from: { type: 'string' },
            to: { type: 'string' },
          },
        },
      },
    },
  };
}

function platformMetricsTool(): Tool {
  return {
    toolSpec: {
      name: 'get_admin_platform_metrics',
      description:
        'Platform admin only. Order funnel (total/completed/cancelled/in progress), sales GMV by currency, payouts, and top stores for a date window. Use for order volume, completion rate, top stores. Same period/country_code/from/to as growth summary.',
      inputSchema: {
        json: {
          type: 'object',
          properties: {
            period: { type: 'string', enum: [...PERIODS] },
            country_code: { type: 'string' },
            from: { type: 'string' },
            to: { type: 'string' },
          },
        },
      },
    },
  };
}

function topAgentsTool(): Tool {
  return {
    toolSpec: {
      name: 'get_admin_top_agents',
      description:
        'Platform admin only. Ranked agents by business_referrals (default) or deliveries in a window. Use for "which agent has the most referrals" or most completed deliveries. Optional limit (1–25, default 10), country_code, period/from/to.',
      inputSchema: {
        json: {
          type: 'object',
          properties: {
            metric: {
              type: 'string',
              enum: ['business_referrals', 'deliveries'],
            },
            limit: { type: 'number' },
            period: { type: 'string', enum: [...PERIODS] },
            country_code: { type: 'string' },
            from: { type: 'string' },
            to: { type: 'string' },
          },
        },
      },
    },
  };
}

function marketsTool(): Tool {
  return {
    toolSpec: {
      name: 'get_admin_markets',
      description:
        'Platform admin only. List supported markets (country codes) for filtering other admin stats tools.',
      inputSchema: { json: { type: 'object', properties: {} } },
    },
  };
}

function listUsersTool(): Tool {
  return {
    toolSpec: {
      name: ADMIN_USER_LIST_TOOL,
      description:
        'Platform admin only (users.read). List or search users by first name, last name, email, or phone. Use for "recent users", "find user by email", "search users named …". Always paginated when limit is omitted (default 5, max 6). Returns hasMore/total — tell the user when more pages exist and suggest asking for the next page. Optional account_type: client, agent, or business. Optional page (1-based).',
      inputSchema: {
        json: {
          type: 'object',
          properties: {
            query: { type: 'string' },
            search: { type: 'string' },
            page: { type: 'number' },
            limit: { type: 'number' },
            account_type: {
              type: 'string',
              enum: ['client', 'agent', 'business'],
            },
            user_type: {
              type: 'string',
              enum: ['client', 'agent', 'business'],
            },
          },
        },
      },
    },
  };
}

function aggregateCount(name: string, filter: string): string {
  const args = filter ? `(${filter})` : '';
  return `${name}${args} { aggregate { count } }`;
}

function buildTotalsQuery(hasCountry: boolean): string {
  const countryVar = hasCountry ? '($country: String!)' : '';
  const address = 'address: { country: { _eq: $country }, status: { _eq: active } }';
  const businessFilter = hasCountry ? `where: { business_addresses: { ${address} } }` : '';
  const clientFilter = hasCountry ? `where: { client_addresses: { ${address} } }` : '';
  const agentFilter = hasCountry ? `where: { agent_addresses: { ${address} } }` : '';
  return `
    query AssistantAdminTotals${countryVar} {
      ${aggregateCount('businesses_aggregate', businessFilter)}
      ${aggregateCount('clients_aggregate', clientFilter)}
      ${aggregateCount('agents_aggregate', agentFilter)}
    }
  `;
}

function resolvePeriod(raw: unknown): AdminPeriod {
  if (typeof raw === 'string' && (PERIODS as readonly string[]).includes(raw)) {
    return raw as AdminPeriod;
  }
  return 'last_30_days';
}

function periodStart(period: AdminPeriod, to: Date): Date {
  if (period === 'all_time') return new Date(ALL_TIME_FROM);
  const from = new Date(to);
  const days = period === 'last_7_days' ? 7 : period === 'last_90_days' ? 90 : 30;
  from.setUTCDate(from.getUTCDate() - days);
  return from;
}

function customRange(
  fromRaw: unknown,
  toRaw: unknown
): { from: string; to: string } | null {
  if (typeof fromRaw !== 'string' || typeof toRaw !== 'string') return null;
  const from = new Date(fromRaw);
  const to = new Date(toRaw);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return null;
  if (from > to) return null;
  return { from: from.toISOString(), to: to.toISOString() };
}

function optionalCountry(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const code = raw.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(code) ? code : undefined;
}

function clampLimit(raw: unknown): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return 10;
  return Math.min(25, Math.max(1, Math.floor(n)));
}

function countOf(block?: AggregateCount | null): number {
  return block?.aggregate?.count ?? 0;
}

function toTopAgent(agent: DeliveryAgentRow, count: number): TopAgentRow {
  return {
    agentId: agent.id,
    agentCode: agent.agent_code,
    firstName: agent.user?.first_name ?? '',
    lastName: agent.user?.last_name ?? '',
    count,
  };
}

function formatGrowth(
  window: WindowParams & { period: AdminPeriod },
  windowed: GrowthAggResult,
  totals: TotalsAggResult
) {
  return {
    period: window.period,
    from: window.from,
    to: window.to,
    countryCode: window.countryCode ?? null,
    newInPeriod: {
      businesses: countOf(windowed.businesses_aggregate),
      clients: countOf(windowed.clients_aggregate),
      agents: countOf(windowed.agents_aggregate),
      saleItems: countOf(windowed.items_aggregate),
      rentalItems: countOf(windowed.rental_items_aggregate),
    },
    currentTotals: {
      businesses: countOf(totals.businesses_aggregate),
      clients: countOf(totals.clients_aggregate),
      agents: countOf(totals.agents_aggregate),
    },
  };
}
