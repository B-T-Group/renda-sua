-- Remove only the seeded sections that no item uses (Fast Food is left alone: it predates this
-- migration on DEV).
DELETE FROM public.item_sub_categories sub
USING public.item_categories category
WHERE sub.item_category_id = category.id
  AND category.name = 'Restaurant & Cooked Food'
  AND sub.name IN ('Starters & Salads', 'Main Dishes', 'Sides', 'Snacks')
  AND NOT EXISTS (SELECT 1 FROM public.items i WHERE i.item_sub_category_id = sub.id);
