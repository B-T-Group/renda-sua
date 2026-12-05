-- Indexes for the agent and business dashboard queries (see docs/engineering/data-loading.md).
-- Each one serves a filter + sort the dashboards run on every open; the
-- single-column indexes they extend stay in place (drops are a separate decision).
--
-- Plain CREATE INDEX (not CONCURRENTLY): hasura migrate apply runs each
-- migration in a transaction, where CONCURRENTLY is not allowed. These tables
-- are small enough that the short write lock is acceptable.

-- Business: order counts by status (GET /dashboard/aggregates, /dashboard/actions)
-- and the Home live-orders list (business_id + current_status NOT IN terminal).
CREATE INDEX IF NOT EXISTS idx_orders_business_status
  ON public.orders (business_id, current_status);

-- Business: GET /orders lists (order_by created_at desc) and "today" totals
-- (business_id + created_at window).
CREATE INDEX IF NOT EXISTS idx_orders_business_created
  ON public.orders (business_id, created_at DESC);

-- Agent: GET /orders for the agent (assigned_agent_id, newest first), incl. the
-- Home active-only list and the limit=1 "has completed" probe.
CREATE INDEX IF NOT EXISTS idx_orders_agent_created
  ON public.orders (assigned_agent_id, created_at DESC)
  WHERE assigned_agent_id IS NOT NULL;

-- Business: cash-exception count and Home cash rows (tiny partial index).
CREATE INDEX IF NOT EXISTS idx_orders_business_cash_pending
  ON public.orders (business_id)
  WHERE reconciliation_status = 'pending_manual_reconciliation';

-- Agent: every GET /orders first looks up the agent's pending claim payments.
CREATE INDEX IF NOT EXISTS idx_mpt_pending_claim_account
  ON public.mobile_payment_transactions (account_id)
  WHERE payment_entity = 'claim_order' AND status = 'pending';
