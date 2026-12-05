# Data loading standard

**Rule: a screen loads only what it renders, when it renders it, and every query it runs is backed by an index.**

This applies to web (`apps/frontend`), mobile (`apps/mobile`), the backend endpoints they call and the Hasura queries behind them. Check it in every review. A PR that adds a request to a screen should say what the request is for and which index serves it.

## Client (web and mobile)

1. **Fetch what is on screen.** Each request must feed something the user can see on that screen (or on a tab that is mounted on purpose, e.g. to show a count badge). Don't fetch "in case": Home must not download lists, history or details that only another screen shows.
2. **Ask the server for the slice you need.** Filter on the server (`filters`, `limit`), not in the client. A Home carousel of active orders asks for active orders only, and "has the user ever done X?" asks for `limit=1`, not the full history.
3. **Paginate lists that grow.** Order history, items, transactions and notifications grow without bound. Use `limit`/offset (or cursor) and load more on scroll. Never ship an unbounded list to a dashboard.
4. **Lazy-load what is below the fold or behind a tab, dialog or sheet.** Load it when it opens, unless a badge on the visible screen needs its count. In that case fetch a count, not the rows.
5. **One request per resource at a time.** Hooks that can mount together (a screen and its children, two screens in a stack, Home and To-do) share one in-flight promise and one in-memory cache:
   - Web: `apps/frontend/src/utils/dashboardDataCache.ts` (`shareInflight`, `readDashboardCache`, `isDashboardCacheFresh`)
   - Mobile: `apps/mobile/src/utils/dashboardDataCache.ts`

   Key the cache by the owner (business id, user id) and clear it on logout.
6. **Paint from cache, then revalidate.** A second screen shows the cached copy at once. Skip the refetch while the copy is fresh (10 s by default; keep it short so changes made on another screen show on the next visit). Live events (order subscriptions, push) trigger a silent refetch. Pull-to-refresh and explicit refresh buttons always go to the network.
7. **No double fetch on mount.** On mobile, a hook that fetches in `useEffect` must not be refetched again by the screen's `useFocusEffect` on the first focus. Refetch on *return* to a screen, and only if the data is stale. Don't call a hook's refresh from the screen if the hook already refreshes itself on focus.
8. **No polling unless the user is waiting on something.** Prefer subscriptions or push. If polling is unavoidable (e.g. waiting for a payment), poll only while that state is on screen, stop when it resolves, and back off.
9. **Reuse what you already have.** Don't call `/users/me` again in a hook when the profile is in context or cache. Don't fetch the same board twice because two components each call the hook. Lift it up or share the cache.
10. **Feature-gated sections don't fetch when hidden.** If a section isn't rendered for this user (wrong focus, flag off, rent-only store), its hook gets `enabled=false`.

## Backend endpoints

1. **Select only the fields the caller renders.** Large shared selections (e.g. `GET_ORDERS`, ~200 lines with nested joins, about 5–6 KB per order) are for detail screens. Dashboards and cards get a slim query or a dedicated endpoint.
2. **Counts are aggregates, not lists.** Return `count`, don't return rows for the client to `.length`.
3. **Run independent queries in parallel** (`Promise.all`), and prefer one Hasura request with several root fields over several requests. No sequential tail after a parallel batch.
4. **Bound every list.** Accept `limit` (with a server-side max) on list endpoints, and order by an indexed column.

## Database

1. **Every new filter, join or sort is backed by an index.** Write the index in the same PR as the query: a composite `(owner_id, status)` or `(owner_id, created_at DESC)` for "my things by status/newest first", or a partial index for small hot subsets (`WHERE status = 'pending'`).
2. **Check the plan.** Run `EXPLAIN (ANALYZE)` on DEV, read-only, through Hasura `run_sql` with `read_only: true`. Look for `Rows Removed by Filter` on owner-scoped queries and for platform-wide index scans filtered down to one owner.
3. **No redundant indexes.** Don't add an index that duplicates a unique constraint or is a prefix of another index. Every index costs writes.
4. **Migrations:** create with the Hasura CLI (unique timestamps), always ship `down.sql`, and use `CREATE INDEX IF NOT EXISTS`. `hasura migrate apply` runs in a transaction, so `CONCURRENTLY` is not available. Call out big-table builds in the PR so they can be applied in a quiet window.

## Review checklist

- [ ] Every request on the screen feeds something visible (or a deliberate badge count).
- [ ] Lists are server-filtered and bounded. No full history on a dashboard.
- [ ] No duplicate requests on mount or focus (check the network tab / Metro logs).
- [ ] Shared data goes through the dashboard cache, keyed by owner and cleared on logout.
- [ ] No new polling, or polling is scoped to a waiting state and stops.
- [ ] Backend: parallel queries, slim selections, `limit` with a max.
- [ ] Every new filter/sort has an index (migration in the PR, `EXPLAIN` checked on DEV).
