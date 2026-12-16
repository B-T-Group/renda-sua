import { HttpException, HttpStatus } from '@nestjs/common';
import { isAlcoholItem } from '../food/drink-classification.util';

/** Inventory row shape shared by checkout preflight and createOrder. */
export interface AlcoholCheckRow {
  id?: string;
  item?: {
    stripe_tax_code_id?: string | null;
    item_sub_category?: {
      name?: string | null;
      item_category?: { name?: string | null } | null;
    } | null;
  } | null;
}

export const ALCOHOL_AGE_CONFIRMATION_REQUIRED = 'ALCOHOL_AGE_CONFIRMATION_REQUIRED';

export function isAlcoholInventoryRow(row: AlcoholCheckRow | null | undefined): boolean {
  const sub = row?.item?.item_sub_category;
  return isAlcoholItem({
    categoryName: sub?.item_category?.name ?? null,
    subCategoryName: sub?.name ?? null,
    stripeTaxCodeId: row?.item?.stripe_tax_code_id ?? null,
  });
}

/** True when any line is alcohol, so checkout must show the legal-drinking-age confirmation. */
export function requiresAlcoholAgeConfirmation(rows: AlcoholCheckRow[] | null | undefined): boolean {
  return (rows ?? []).some((row) => isAlcoholInventoryRow(row));
}

/**
 * Server-side gate for order creation: an order containing alcohol is refused unless the
 * buyer ticked "I confirm I'm of legal drinking age" (alcohol_age_confirmed: true).
 */
export function assertAlcoholAgeConfirmed(
  rows: AlcoholCheckRow[] | null | undefined,
  confirmed: unknown
): void {
  if (confirmed === true || !requiresAlcoholAgeConfirmation(rows)) return;
  throw new HttpException(
    {
      statusCode: HttpStatus.BAD_REQUEST,
      success: false,
      error: ALCOHOL_AGE_CONFIRMATION_REQUIRED,
      message:
        'This order contains alcohol. Confirm that you are of legal drinking age to place it.',
    },
    HttpStatus.BAD_REQUEST
  );
}
