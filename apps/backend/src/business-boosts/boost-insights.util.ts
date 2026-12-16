import type { MetaInsightsRow } from '../meta-marketing/meta-marketing.types';

/** Meta can restate delivery numbers for a while; keep re-syncing for 3 days after the end. */
export const BOOST_ATTRIBUTION_WINDOW_DAYS = 3;
/** Meta insights time_range is capped; boosts run at most 60 days. */
export const BOOST_INSIGHTS_MAX_DAYS = 62;

const int = (v?: string) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const dec = (v: string | undefined, places: number) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return 0;
  const f = 10 ** places;
  return Math.round(n * f) / f;
};

export interface BoostInsightNumbers {
  impressions: number;
  reach: number;
  clicks: number;
  link_clicks: number;
  ctr: number;
  spend_cad: number;
  cpc_cad: number | null;
}

export function mapInsightsRow(row: MetaInsightsRow): BoostInsightNumbers {
  const clicks = int(row.clicks);
  const spend = dec(row.spend, 2);
  return {
    impressions: int(row.impressions),
    reach: int(row.reach),
    clicks,
    link_clicks: int(row.inline_link_clicks),
    ctr: dec(row.ctr, 4),
    spend_cad: spend,
    cpc_cad: row.cpc !== undefined ? dec(row.cpc, 4) : clicks > 0 ? Math.round((spend / clicks) * 10000) / 10000 : null,
  };
}

export function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Meta reports `date_start` in the AD ACCOUNT timezone (act_1464574301829462: Africa/Douala, UTC+1,
 *  no DST). Daily snapshots therefore follow Douala days, not the store's or the viewer's local day.
 *  [since, until] for a boost: from its start (one day early for timezone slack) to today or end + 1 day. */
export function insightsRange(params: { startsAt?: string | null; activatedAt?: string | null; endsAt?: string | null; now: Date }): { since: string; until: string } | null {
  const startIso = params.startsAt || params.activatedAt;
  if (!startIso) return null;
  const start = new Date(new Date(startIso).getTime() - 24 * 3600 * 1000);
  const endCap = params.endsAt ? new Date(new Date(params.endsAt).getTime() + 24 * 3600 * 1000) : params.now;
  const until = endCap < params.now ? endCap : params.now;
  if (until < start) return null;
  const maxStart = new Date(until.getTime() - BOOST_INSIGHTS_MAX_DAYS * 24 * 3600 * 1000);
  return { since: isoDate(start < maxStart ? maxStart : start), until: isoDate(until) };
}

export function budgetUsedPercent(spentCad: number, budgetCad: number): number {
  if (!(budgetCad > 0)) return 0;
  return Math.min(100, Math.round((spentCad / budgetCad) * 1000) / 10);
}
