/**
 * Read-only parity harness: original in-memory ranking vs the catalog_listings index.
 *
 *   npm run catalog:parity -- --markets CM,CA --out parity.json --timings 5
 *
 * Needs HASURA_GRAPHQL_ENDPOINT and HASURA_GRAPHQL_ADMIN_SECRET. Sends queries only.
 * The index comparison uses k_score_legacy; the retune is measured separately.
 * Exits 1 when a market misses the parity gate.
 */
import 'reflect-metadata';
import { writeFileSync } from 'fs';
import { parseArgs } from 'util';
import { Logger } from '@nestjs/common';
import { GraphQLClient } from 'graphql-request';
import { requestHasuraQueryWithInterestOnlyFallback } from '../hasura/hasura-request.util';
import { CatalogIndexService } from '../inventory-items/catalog-index/catalog-index.service';
import type { CompareOutcome } from '../inventory-items/catalog-index/catalog-compare';
import { buildParityMatrix, PARITY_MIN_OVERLAP, type ParityCase } from '../inventory-items/catalog-index/catalog-parity-matrix';
import { DiscoverySignalsService } from '../inventory-items/discovery/discovery-signals.service';
import { InventoryItemsService, type GetInventoryItemsQuery } from '../inventory-items/inventory-items.service';
import { VariantInventoryService } from '../item-variants/variant-inventory.service';

const HISTORY_CLIENT = `
  query ParityHistoryClients {
    orders(where: { current_status: { _eq: complete }, client_id: { _is_null: false } }, order_by: { created_at: desc }, limit: 300) {
      client_id
      client { user_id }
      order_items { business_inventory_id }
    }
  }`;

const { values: opt } = parseArgs({ options: {
  markets: { type: 'string' }, out: { type: 'string' }, timings: { type: 'string', default: '0' },
  only: { type: 'string' }, verbose: { type: 'boolean', default: false }, quick: { type: 'boolean', default: false },
  'classic-only': { type: 'boolean', default: false },
} });

const endpoint = process.env.HASURA_GRAPHQL_ENDPOINT;
const secret = process.env.HASURA_GRAPHQL_ADMIN_SECRET;
if (!endpoint || !secret) {
  console.error('Set HASURA_GRAPHQL_ENDPOINT and HASURA_GRAPHQL_ADMIN_SECRET.');
  process.exit(2);
}
if (!opt.verbose) Logger.overrideLogger(false);

const gql = new GraphQLClient(endpoint, { headers: { 'x-hasura-admin-secret': secret } });
// Reuses identical reads inside one case; cleared between cases and off while timing.
let memo: Map<string, Promise<unknown>> | null = null;
const hasura: any = {
  executeQuery: (query: string, variables?: any) => {
    if (/\bmutation\b/.test(query.replace(/#.*/g, ''))) throw new Error('read_only');
    const send = () => requestHasuraQueryWithInterestOnlyFallback((q) => gql.request(q, variables), query);
    if (!memo) return send();
    const key = query + JSON.stringify(variables ?? {});
    if (!memo.has(key)) memo.set(key, send());
    return memo.get(key)!.then((v) => structuredClone(v));
  },
  executeMutation: () => { throw new Error('read_only'); },
};
let viewer: { client: string; user: string } | null = null;
let region: ParityCase['region'];
const index = new CatalogIndexService(hasura);
const service = new InventoryItemsService(
  hasura,
  { getUser: async () => { if (!viewer) throw new Error('anonymous'); return { client: { id: viewer.client } }; }, getUserId: () => viewer?.user } as any,
  { reverseGeocode: async () => region ?? {} } as any,
  { get: () => undefined } as any, {} as any, {} as any,
  new VariantInventoryService(hasura), new DiscoverySignalsService(hasura), undefined, undefined, index
);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const median = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];
const q = (market: string, sort: any = 'recommended', extra: Partial<GetInventoryItemsQuery> = {}): GetInventoryItemsQuery =>
  ({ country_code: market, limit: 50, page: 1, include_unavailable: true, discovery: { sort }, ...extra });

async function main() {
  const listed = (await index.parityInputs({ markets: true })).markets ?? {};
  const markets = opt.markets ? opt.markets.split(',').map((m) => m.trim().toUpperCase()) : Object.keys(listed).sort();
  const orders: any[] = (await hasura.executeQuery(HISTORY_CLIENT)).orders ?? [];
  const report: any[] = [];
  let failed = false;
  let retryBudget = 10;

  for (const market of markets) {
    viewer = null; region = undefined; memo = new Map();
    const candidates = await service.catalogCompareCandidates(q(market));
    if (!candidates.length) { console.log(`${market}: skipped (no listings or market not supported)`); continue; }
    const ids = new Set(candidates.map((c) => c.id));
    const hit = orders.find((o) => o.client?.user_id && o.order_items.some((i: any) => ids.has(i.business_inventory_id)));
    const cases = buildParityMatrix(market, candidates, { history: Boolean(hit), classic: true, classicOnly: opt['classic-only'] }).filter((c) => !opt.only || c.name.includes(opt.only));
    const entry: any = { market, listings: candidates.length, cases: [], timings: [] };
    report.push(entry);
    const gate: Record<string, number> = {};

    let memoAt = Date.now();
    for (const c of cases) {
      if (Date.now() - memoAt > 30_000) { memo = new Map(); memoAt = Date.now(); }
      viewer = c.viewer === 'history' ? { client: hit.client_id, user: hit.client.user_id } : null;
      region = c.region;
      const run = () => service.compareCatalogPaths(c.query, { walk: c.walk && !opt.quick });
      let out: CompareOutcome | null = null;
      let error: string | undefined;
      try {
        out = await run();
        // One retry after the sync interval absorbs changes that landed mid-comparison.
        if (out?.result.verdict === 'mismatch' && retryBudget-- > 0) { await sleep(12_000); memo = new Map(); out = await run(); }
      } catch (e: any) {
        error = String(e?.message ?? e).slice(0, 300);
        // A network blip from outside the cluster is not a parity failure; a second timeout is.
        if (/_timeout$/.test(error)) {
          try { out = await run(); error = undefined; } catch (e2: any) { error = String(e2?.message ?? e2).slice(0, 300); }
        }
      }
      entry.cases.push({ name: c.name, sort: c.sort, viewer: c.viewer, ...out, error });
      const r = out?.result;
      console.log(`  ${market} ${c.sort.padEnd(11)} ${c.name.padEnd(17)} ${r ? `${r.verdict} total=${r.total.old}/${r.total.new}${r.moved ? ` moved=${r.moved}@${r.firstDiff}` : ''}${r.causes.length ? ' ' + r.causes : ''}${r.fields.length ? ' fields=' + r.fields : ''}${r.retune ? ` retune_moved=${r.retune.moved}` : ''}` : `error ${error ?? 'skipped'}`}`);
      if (!r || r.verdict === 'mismatch') failed = true;
    }
    viewer = null; region = undefined; memo = null;

    // Raw top-50 overlap, before acknowledged differences are removed.
    for (const x of entry.cases.filter((x: any) => x.name === 'all' && x.result)) {
      const o = x.topOverlap ?? (x.result.size ? x.result.overlap / x.result.size : 1);
      gate[x.sort] = Math.round(1000 * o) / 10;
      if (o < PARITY_MIN_OVERLAP && x.result.verdict !== 'explained') failed = true;
    }
    entry.top50 = gate;

    entry.retune = {};
    for (const c of cases.filter((c) => c.sort === 'recommended' && ['all', 'located'].includes(c.name))) {
      region = c.region;
      // Informational only: a failure here must not lose the parity report.
      const rep = await service.catalogRetuneReport(c.query, candidates).catch((e) => { console.log(`  ${market} retune ${c.name}: unavailable (${String(e?.message ?? e).slice(0, 120)})`); return null; });
      if (!rep) continue;
      entry.retune[c.name] = rep;
      for (const k of ['top20', 'top50'] as const) {
        const x = rep[k];
        console.log(`  ${market} retune ${c.name} ${k}: overlap ${x.overlap}/${x.size}, moved ${x.moved}, stores ${x.before.stores}->${x.after.stores}, largest store ${x.before.largestStore}->${x.after.largestStore}`);
        for (const s of ['legacy', 'retuned'] as const) {
          const d = rep.diversity?.[s][k];
          if (d) console.log(`  ${market} cap ${c.name} ${s} ${k}: businesses ${d.before.businesses}->${d.after.businesses}, largest ${d.before.largestBusiness}->${d.after.largestBusiness}`);
        }
      }
    }
    region = undefined;
    const all = cases.find((c) => c.sort === 'recommended' && c.name === 'all');
    if (all) {
      const ph = await service.catalogPhotoReport(all.query, candidates).catch((e) => { console.log(`  ${market} photo: unavailable (${String(e?.message ?? e).slice(0, 120)})`); return null; });
      if (ph) {
        entry.photo = ph;
        console.log(`  ${market} photo: scored ${ph.scored}/${ph.total}, below neutral ${ph.penalised}`);
        for (const s of ['legacy', 'retuned'] as const) {
          const e = ph[s];
          console.log(`  ${market} photo ${s}: gained ${e.gained}, lost ${e.lost}, top20 overlap ${e.top20.overlap}, moved ${e.top20.moved}, businesses ${e.top20.before.businesses}->${e.top20.after.businesses}, largest ${e.top20.before.largestBusiness}->${e.top20.after.largestBusiness}`);
        }
      }
    }

    const runs = Number(opt.timings);
    if (runs > 0) {
      const located = cases.find((c) => c.name === 'located');
      for (const [name, query] of [['page_1', q(market, 'recommended', { limit: 25 })], ['page_3', q(market, 'recommended', { limit: 25, page: 3 })],
        ...(located ? [['located', { ...located.query, limit: 25 }] as const] : []),
        // The harness has no candidate cache, so every original-path run here is a cold build.
        ...([['cheapest', 'all'], ['cheapest', 'located'], ['cheapest', 'category'], ['fastest', 'located'], ['deals', 'all'],
          ['top_rated', 'all'], ['relevance', 'all'], ['relevance', 'located'], ['relevance', 'category'], ['relevance_stock', 'category']] as const)
          .flatMap(([s, n]) => cases.filter((c) => c.sort === s && c.name === n).map((c) => [`${s}:${n}`, { ...c.query, limit: 25 }] as [string, GetInventoryItemsQuery])),
      ] as Array<[string, GetInventoryItemsQuery]>) {
        region = located?.region;
        await service.timeCatalogPaths(query);
        const t: Array<{ oldMs: number; newMs: number }> = [];
        for (let i = 0; i < runs; i++) t.push((await service.timeCatalogPaths(query))!);
        const row = { name, runs, oldMs: median(t.map((x) => x.oldMs)), newMs: median(t.map((x) => x.newMs)) };
        entry.timings.push(row);
        console.log(`  ${market} timing ${name}: old ${row.oldMs} ms, new ${row.newMs} ms`);
      }
    }
    const count = (v: string) => entry.cases.filter((x: any) => (x.result?.verdict ?? 'error') === v).length;
    entry.summary = { cases: entry.cases.length, match: count('match'), explained: count('explained'), mismatch: count('mismatch'), error: count('error') };
    entry.bySort = {};
    for (const x of entry.cases) {
      const b = (entry.bySort[x.sort] ??= { match: 0, explained: 0, mismatch: 0, error: 0 });
      b[x.result?.verdict ?? 'error']++;
    }
    console.log(`${market}: ${JSON.stringify(entry.summary)} top50=${JSON.stringify(gate)}`);
  }
  if (opt.out) writeFileSync(opt.out, JSON.stringify({ at: new Date().toISOString(), passed: !failed, markets: report }, null, 2));
  process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error(String(e?.message ?? e).slice(0, 500)); process.exit(2); });
