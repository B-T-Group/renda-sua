-- Restaurant-style Food section (backend step 1).
-- business_locations.is_restaurant marks a location as a restaurant: the client Food section
-- lists only these locations (GET /restaurants) and shows their dishes as a menu
-- (GET /restaurants/:locationId/menu). cuisine_label is the short cuisine line shown under the
-- restaurant name ("Cameroonian", "Grill & Fish"), set by the business owner.
-- Locks: ADD COLUMN with a constant default is metadata-only in Postgres 11+ (no table rewrite);
-- the backfill touches only the few locations that sell cooked food or have eat-in tables.
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.business_locations
  ADD COLUMN IF NOT EXISTS is_restaurant boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS cuisine_label text NULL;

ALTER TABLE public.business_locations
  DROP CONSTRAINT IF EXISTS business_locations_cuisine_label_length;
ALTER TABLE public.business_locations
  ADD CONSTRAINT business_locations_cuisine_label_length
  CHECK (cuisine_label IS NULL OR char_length(cuisine_label) BETWEEN 1 AND 60);

COMMENT ON COLUMN public.business_locations.is_restaurant IS
  'Owner setting "This location is a restaurant". Restaurants are listed in the client Food section (GET /restaurants).';
COMMENT ON COLUMN public.business_locations.cuisine_label IS
  'Optional short cuisine line shown under the restaurant name (1-60 chars).';

-- Backfill (Samuel, 2026-12-16): a location is a restaurant when it has active cooked-food
-- inventory (items.is_cooked_food or the "Restaurant & Cooked Food" category) or any eat-in
-- table row (archived tables included: the location has run eat-in before).
UPDATE public.business_locations bl
SET is_restaurant = true
WHERE bl.is_restaurant = false
  AND (
    EXISTS (
      SELECT 1
      FROM public.business_inventory bi
      JOIN public.items i ON i.id = bi.item_id
      LEFT JOIN public.item_sub_categories sc ON sc.id = i.item_sub_category_id
      LEFT JOIN public.item_categories c ON c.id = sc.item_category_id
      WHERE bi.business_location_id = bl.id
        AND bi.is_active = true
        AND (i.is_cooked_food = true OR c.name = 'Restaurant & Cooked Food')
    )
    OR EXISTS (
      SELECT 1 FROM public.business_location_tables t
      WHERE t.business_location_id = bl.id
    )
  );

-- GET /restaurants starts from active restaurant locations (small partial index).
CREATE INDEX IF NOT EXISTS business_locations_is_restaurant_idx
  ON public.business_locations (is_active, business_id)
  WHERE is_restaurant = true;
