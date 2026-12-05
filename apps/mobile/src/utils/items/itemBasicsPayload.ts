import type { UpdateBusinessItemPayload } from '../../types/business/items';

/** Fields owned by the Basics editor. Price, payment and stock live in their own editors. */
export const BASICS_FIELDS = [
  'name',
  'description',
  'item_sub_category_id',
  'brand_id',
  'model',
  'sku',
  'weight',
  'weight_unit',
  'dimensions',
] as const satisfies ReadonlyArray<keyof UpdateBusinessItemPayload>;

/** Keeps only `keys`, so a section save never resets another section's fields. */
export function pickPayload(
  payload: UpdateBusinessItemPayload,
  keys: ReadonlyArray<keyof UpdateBusinessItemPayload>
): UpdateBusinessItemPayload {
  const out: Record<string, unknown> = {};
  for (const key of keys) {
    if (payload[key] !== undefined) out[key] = payload[key];
  }
  return out as UpdateBusinessItemPayload;
}
