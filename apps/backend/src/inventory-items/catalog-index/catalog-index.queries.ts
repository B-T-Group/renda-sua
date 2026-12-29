/** Admin-only documents for the catalog read model. No client role can call these. */
export const CATALOG_SYNC_TICK = `
  mutation CatalogSyncTick($batch: Int!) {
    catalog_sync_tick(args: { p_batch: $batch }) {
      result
    }
  }
`;

export const CATALOG_PAGE = `
  query CatalogPage($args: jsonb!) {
    catalog_page(args: { p_args: $args }) {
      result
    }
  }
`;

export const CATALOG_PARITY_INPUTS = `
  query CatalogParityInputs($args: jsonb!) {
    catalog_parity_inputs(args: { p_args: $args }) {
      result
    }
  }
`;

export const CATALOG_PHOTO_SCORES = `
  query CatalogPhotoScores($args: jsonb!) {
    catalog_photo_scores_map(args: { p_args: $args }) {
      result
    }
  }
`;

export const CATALOG_PHOTO_QUEUE = `
  mutation CatalogPhotoQueue($args: jsonb!) {
    catalog_photo_queue(args: { p_args: $args }) {
      result
    }
  }
`;
