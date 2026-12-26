-- Remove only grids created by this migration that no statement references.
DELETE FROM public.representative_commission_grids grid
WHERE grid.id IN (
  '7d3c1a10-2026-4122-8000-000000000001',
  '7d3c1a10-2026-4122-8000-000000000002',
  '7d3c1a10-2026-4122-8000-000000000003'
)
AND NOT EXISTS (
  SELECT 1
  FROM public.representative_commission_statements statement
  WHERE statement.grid_id = grid.id
);
