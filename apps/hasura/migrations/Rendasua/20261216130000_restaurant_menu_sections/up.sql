-- Fixed restaurant menu sections (Samuel, 2026-12-16): seed the cooked-food subcategories
-- that are missing. Existing rows (Breakfast, Grilled & BBQ, Desserts & Pastries,
-- Drinks & Juices, Local Dishes) are reused; "Local Dishes" stays the fallback and is shown
-- as "Other dishes". Fast Food is re-created where it is missing (prod).
-- Section order, EN/FR labels and the Alcohol section live in code
-- (apps/backend/src/food/restaurant-menu-sections.ts); no schema change.

SELECT setval(
  pg_get_serial_sequence('public.item_sub_categories', 'id'),
  GREATEST((SELECT COALESCE(MAX(id), 1) FROM public.item_sub_categories), 1)
);

INSERT INTO public.item_sub_categories (
  item_category_id,
  name,
  description,
  status,
  google_product_category,
  fb_product_category
)
SELECT
  category.id,
  candidate.name,
  candidate.description,
  'active',
  (SELECT g.id FROM public.google_product_categories g WHERE g.id = candidate.google_product_category),
  (SELECT f.id FROM public.fb_product_categories f WHERE f.id = candidate.fb_product_category)
FROM public.item_categories category
CROSS JOIN (
  VALUES
    ('Starters & Salads', 'Starters, soups and salads', 499988::bigint, 7),
    ('Main Dishes', 'Main plates and traditional cooked dishes', 499988::bigint, 7),
    ('Fast Food', 'Burgers, pizza, fried chicken and other quick cooked meals', 499988::bigint, 7),
    ('Sides', 'Side dishes such as fries, plantain, rice and sticks', 499988::bigint, 7),
    ('Snacks', 'Small bites and street snacks', 499988::bigint, 7)
) AS candidate(name, description, google_product_category, fb_product_category)
WHERE category.name = 'Restaurant & Cooked Food'
  AND NOT EXISTS (
    SELECT 1
    FROM public.item_sub_categories existing
    WHERE existing.item_category_id = category.id
      AND lower(existing.name) = lower(candidate.name)
  );
