/** Admin-only documents for the catalog read model. No client role can call these. */
export const CATALOG_SYNC_TICK = `
  mutation CatalogSyncTick($batch: Int!) {
    catalog_sync_tick(args: { p_batch: $batch }) {
      result
    }
  }
`;
