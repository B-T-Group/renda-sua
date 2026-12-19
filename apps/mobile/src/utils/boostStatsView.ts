/**
 * Boost stats page helpers (pure, shared by the chart and the budget card).
 * Days follow the Douala calendar day (UTC+1, no DST), like the backend daily series.
 */

export type BoostChartMetric = 'clicks' | 'impressions' | 'store_views';

export type BoostChartSlot = {
  date: string;
  value: number;
  /** True when no data exists for that day yet (future day or not synced). */
  placeholder: boolean;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const DOUALA_OFFSET_MS = 60 * 60 * 1000;
/** Never draw more than this many day slots (matches the backend 62-day snapshot cap). */
export const BOOST_CHART_MAX_SLOTS = 31;

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export function doualaDayOf(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return null;
  return new Date(t + DOUALA_OFFSET_MS).toISOString().slice(0, 10);
}

function addDays(day: string, n: number): string {
  return new Date(new Date(day + 'T12:00:00Z').getTime() + n * DAY_MS).toISOString().slice(0, 10);
}

function daysBetween(a: string, b: string): number {
  return Math.round((new Date(b + 'T12:00:00Z').getTime() - new Date(a + 'T12:00:00Z').getTime()) / DAY_MS);
}

/**
 * One slot per campaign day, so a single day of data is drawn as one narrow bar
 * among the campaign's days instead of one block filling the card.
 */
export function buildBoostChartSlots(input: {
  metric: BoostChartMetric;
  daily: Array<Record<string, unknown>>;
  storeViewsDaily?: Array<{ date: string; store_views?: number | string; store_app_views?: number | string }> | null;
  startIso?: string | null;
  durationDays?: number | null;
  endIso?: string | null;
  now?: Date;
}): BoostChartSlot[] {
  const values = new Map<string, number>();
  if (input.metric === 'store_views') {
    for (const d of input.storeViewsDaily ?? []) {
      if (d?.date) values.set(d.date, num(d.store_views));
    }
  } else {
    for (const d of input.daily ?? []) {
      const day = typeof d?.snapshot_date === 'string' ? d.snapshot_date : null;
      if (day) values.set(day, num(d[input.metric]));
    }
  }
  const known = [...values.keys()].sort();
  const start = doualaDayOf(input.startIso) ?? known[0] ?? null;
  if (!start) return [];
  const duration = Math.max(1, Math.round(num(input.durationDays) || 1));
  let end = addDays(start, duration - 1);
  const lastKnown = known[known.length - 1];
  if (lastKnown && lastKnown > end) end = lastKnown;
  // Running boosts extended past their planned days keep growing up to today.
  const today = doualaDayOf((input.now ?? new Date()).toISOString());
  const finished = doualaDayOf(input.endIso);
  if (!finished && today && today > end) end = today;
  if (known[0] && known[0] < start) {
    // Data one day early (timezone slack): start from the first known day.
    return buildRange(known[0], end, values, today, finished);
  }
  return buildRange(start, end, values, today, finished);
}

function buildRange(
  start: string,
  end: string,
  values: Map<string, number>,
  today: string | null,
  finished: string | null
): BoostChartSlot[] {
  const span = Math.max(0, daysBetween(start, end));
  const from = span + 1 > BOOST_CHART_MAX_SLOTS ? addDays(end, -(BOOST_CHART_MAX_SLOTS - 1)) : start;
  const out: BoostChartSlot[] = [];
  for (let d = from; d <= end; d = addDays(d, 1)) {
    const has = values.has(d);
    const future = (!!today && d > today) || (!!finished && d > finished);
    out.push({ date: d, value: has ? values.get(d) ?? 0 : 0, placeholder: !has || future });
  }
  return out;
}

/** Short day label: "Dec 18" / "18 déc." */
export function formatBoostChartDay(day: string, language: string): string {
  const d = new Date(day + 'T12:00:00Z');
  if (Number.isNaN(d.getTime())) return day;
  return d.toLocaleDateString(language, { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

/** "Started Dec 18" date part: "Dec 18" / "18 déc." */
export function formatBoostStartDate(iso: string | null | undefined, language: string): string | null {
  const day = doualaDayOf(iso);
  return day ? formatBoostChartDay(day, language) : null;
}

/** Spent / remaining parts of the ad budget in the currency the business paid. */
export function boostBudgetParts(adBudget: number | string, currency: string, percent: number) {
  const budget = Math.max(0, num(adBudget));
  const pct = Math.max(0, Math.min(100, num(percent)));
  const round = (v: number) => (currency === 'XAF' ? Math.round(v) : Math.round(v * 100) / 100);
  const spent = round((budget * pct) / 100);
  return { budget, spent, remaining: round(Math.max(0, budget - spent)), percent: Math.round(pct) };
}
