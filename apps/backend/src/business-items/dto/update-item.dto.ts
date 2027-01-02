export class UpdateItemDto {
  name?: string;
  description?: string;
  item_sub_category_id?: number;
  /** Resolve or create subcategory from names (alternative to item_sub_category_id). */
  categoryName?: string;
  subCategoryName?: string;
  weight?: number | null;
  weight_unit?: string | null;
  dimensions?: string | null;
  price?: number | null;
  currency?: string;
  sku?: string | null;
  brand_id?: string | null;
  /** Resolve or create brand from name (alternative to brand_id). */
  brandName?: string;
  model?: string | null;
  color?: string | null;
  is_fragile?: boolean;
  is_perishable?: boolean;
  /** True when the item is used / pre-owned (not new). */
  is_used?: boolean;
  requires_special_handling?: boolean;
  max_delivery_distance?: number | null;
  estimated_delivery_time?: number | null;
  /** Typical minutes to cook the dish (cooked food only). */
  preparation_minutes?: number | null;
  /** True when this is a cooked/restaurant dish. */
  is_cooked_food?: boolean;
  /** When true, Mobile Money pay-later collects an initial deposit. Not allowed on cooked food. */
  initial_deposit_enabled?: boolean;
  /** Whole-number percent from 1 to 25. Required when the deposit is enabled. */
  initial_deposit_percent?: number | null;
  min_order_quantity?: number;
  max_order_quantity?: number | null;
  is_active?: boolean;
  pay_on_delivery_enabled?: boolean;
  export_available?: boolean;
  /** ISO-2 destination markets; omit to leave unchanged, empty array to clear. */
  export_market_country_codes?: string[];
  pay_at_pickup_enabled?: boolean;
  shipping_enabled?: boolean;
  shipping_price?: number | null;
  shipping_currency?: string;
  stripe_tax_code_id?: string;
  /** Per-item price negotiation override: true = negotiable, false = not negotiable, null = inherit business location default. */
  negotiation_enabled?: boolean | null;
  /** Optional private minimum acceptable price for auto-declining low offers (merchant-only, never revealed to clients). */
  min_negotiable_price?: number | null;
  /**
   * Edge case (spec section 3): saving content edits on a rejected item resubmits it.
   * When an appeal is pending, the business must confirm the withdraw, else 409
   * ITEM_APPEAL_WITHDRAW_CONFIRM_REQUIRED and nothing is saved.
   */
  confirmWithdrawAppeal?: boolean;
}

