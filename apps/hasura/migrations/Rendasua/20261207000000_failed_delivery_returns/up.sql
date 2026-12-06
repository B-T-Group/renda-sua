-- Return of the item after a failed delivery: the agent brings it back, hands it over
-- in the app (or ops marks it), the seller accepts or disputes. Accepting records the
-- return, restores stock and, for an item fault with a paid seller, takes the seller's
-- net earnings back (once). The refund to the client happens earlier, at resolution.
--
-- state: pending -> handed_over -> accepted | disputed -> accepted | closed
--        pending -> at_hub -> handed_over (item dropped at a Rendasua hub / drop point,
--        then ops record that it reached the seller)
--        (ops can close a pending / at_hub / handed_over / disputed return by hand).
-- There is no hub table: the hub is a free-text reference recorded by the agent or ops.
CREATE TABLE IF NOT EXISTS public.failed_delivery_returns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  failed_delivery_id uuid NOT NULL UNIQUE
    REFERENCES public.failed_deliveries (id) ON DELETE CASCADE,
  order_id uuid NOT NULL REFERENCES public.orders (id) ON DELETE CASCADE,
  business_id uuid NOT NULL REFERENCES public.businesses (id),
  agent_id uuid NULL REFERENCES public.agents (id),
  fault text NOT NULL,
  state text NOT NULL DEFAULT 'pending',
  -- Net merchant earnings to take back on accept (item fault, seller already paid); 0 otherwise.
  clawback_amount numeric(12, 2) NOT NULL DEFAULT 0,
  clawback_taken numeric(12, 2) NULL,
  clawback_done_at timestamptz NULL,
  restore_inventory boolean NOT NULL DEFAULT true,
  restocked_at timestamptz NULL,
  -- Where the item went: straight to the seller's store, or via a hub / drop point.
  handover_destination text NULL,
  handover_reference text NULL,
  at_hub_at timestamptz NULL,
  handed_over_at timestamptz NULL,
  handed_over_by uuid NULL,
  handover_note text NULL,
  responded_at timestamptz NULL,
  response_note text NULL,
  ops_alerted_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT failed_delivery_returns_fault_check
    CHECK (fault IN ('agent_fault', 'client_fault', 'item_fault')),
  CONSTRAINT failed_delivery_returns_state_check
    CHECK (state IN ('pending', 'at_hub', 'handed_over', 'accepted', 'disputed', 'closed')),
  CONSTRAINT failed_delivery_returns_destination_check
    CHECK (handover_destination IS NULL OR handover_destination IN ('store', 'hub'))
);

-- Lookups by order (agent / seller / admin screens) and the order FK.
CREATE INDEX IF NOT EXISTS idx_failed_delivery_returns_order_id
  ON public.failed_delivery_returns (order_id);
-- Seller's open returns; also covers the business FK.
CREATE INDEX IF NOT EXISTS idx_failed_delivery_returns_business_open
  ON public.failed_delivery_returns (business_id, created_at)
  WHERE state IN ('pending', 'at_hub', 'handed_over', 'disputed');
-- Agent's pending returns; also covers the agent FK.
CREATE INDEX IF NOT EXISTS idx_failed_delivery_returns_agent_pending
  ON public.failed_delivery_returns (agent_id)
  WHERE state = 'pending';
-- Ops sweep: nothing handed over / stuck at the hub / nothing answered for 1 day, alerted once.
CREATE INDEX IF NOT EXISTS idx_failed_delivery_returns_sweep_pending
  ON public.failed_delivery_returns (created_at)
  WHERE state = 'pending' AND ops_alerted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_failed_delivery_returns_sweep_handed_over
  ON public.failed_delivery_returns (handed_over_at)
  WHERE state = 'handed_over' AND ops_alerted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_failed_delivery_returns_sweep_at_hub
  ON public.failed_delivery_returns (at_hub_at)
  WHERE state = 'at_hub' AND ops_alerted_at IS NULL;
