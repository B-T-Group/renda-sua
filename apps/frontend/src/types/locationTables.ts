/** A location's table for eat-in orders (GET /business-locations/:id/tables). */
export interface LocationTableActiveOrder {
  id: string;
  order_number: string;
  current_status: string;
}

export interface LocationTable {
  id: string;
  business_location_id: string;
  name: string;
  zone: string | null;
  seats: number | null;
  sort_order: number;
  created_at?: string;
  updated_at?: string;
  /** Open eat-in orders at this table (confirmed, preparing or ready). */
  active_orders?: LocationTableActiveOrder[];
}

export interface LocationTableInput {
  name?: string;
  zone?: string | null;
  seats?: number | null;
}

export interface BulkTablesInput {
  prefix?: string;
  from: number;
  to: number;
  zone?: string | null;
  seats?: number | null;
}
