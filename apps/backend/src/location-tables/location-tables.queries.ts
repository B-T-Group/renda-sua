export const LOCATION_TABLES_OWNER_QUERY = `
  query LocationTablesOwner($locationId: uuid!) {
    business_locations_by_pk(id: $locationId) {
      id
      business_id
      business { user_id }
    }
  }
`;

const TABLE_FIELDS = `
  id
  business_location_id
  name
  zone
  seats
  sort_order
  archived_at
  created_at
  updated_at
`;

/**
 * Active tables in order (idx business_location_tables_location_sort_idx) and
 * the open eat-in orders sitting at them (idx_orders_location_table_active).
 */
export const LIST_LOCATION_TABLES_QUERY = `
  query ListLocationTables($locationId: uuid!, $statuses: [order_status!]!) {
    business_location_tables(
      where: { business_location_id: { _eq: $locationId }, archived_at: { _is_null: true } }
      order_by: [{ sort_order: asc }, { name: asc }]
    ) { ${TABLE_FIELDS} }
    orders(
      where: {
        business_location_id: { _eq: $locationId }
        table_id: { _is_null: false }
        current_status: { _in: $statuses }
      }
      order_by: { created_at: asc }
    ) {
      id
      order_number
      table_id
      current_status
    }
  }
`;

/** Active names + highest sort_order (same partial indexes). */
export const ACTIVE_TABLE_NAMES_QUERY = `
  query ActiveTableNames($locationId: uuid!) {
    business_location_tables(
      where: { business_location_id: { _eq: $locationId }, archived_at: { _is_null: true } }
      order_by: { sort_order: desc }
    ) {
      id
      name
      sort_order
    }
  }
`;

export const TABLE_BY_ID_QUERY = `
  query LocationTableById($id: uuid!) {
    business_location_tables_by_pk(id: $id) { ${TABLE_FIELDS} }
  }
`;

export const INSERT_TABLES_MUTATION = `
  mutation InsertLocationTables($objects: [business_location_tables_insert_input!]!) {
    insert_business_location_tables(objects: $objects) {
      returning { ${TABLE_FIELDS} }
    }
  }
`;

export const UPDATE_TABLE_MUTATION = `
  mutation UpdateLocationTable($id: uuid!, $set: business_location_tables_set_input!) {
    update_business_location_tables_by_pk(pk_columns: { id: $id }, _set: $set) { ${TABLE_FIELDS} }
  }
`;

export const REORDER_TABLES_MUTATION = `
  mutation ReorderLocationTables($updates: [business_location_tables_updates!]!) {
    update_business_location_tables_many(updates: $updates) { affected_rows }
  }
`;
