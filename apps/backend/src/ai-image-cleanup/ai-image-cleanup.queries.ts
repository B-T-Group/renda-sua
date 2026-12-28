export const JOB_FIELDS = `
  id
  business_id
  item_id
  item_variant_id
  requested_by_user_id
  status
  tokens_reserved
  tokens_consumed
  tokens_refunded
  nongiftable_reserved
  mode
  source
  created_at
  updated_at
  completed_at
`;

export const RESULT_FIELDS = `
  id
  job_id
  business_image_id
  item_variant_image_id
  rental_item_image_id
  kind
  original_image_url
  original_s3_key
  cleaned_image_url
  cleaned_s3_key
  status
  error_message
  retry_of_result_id
  confidence_score
  confidence_tier
  confidence_signals
  changes
  applied_at
  reverted_at
  provider
  provider_model
  created_at
  updated_at
  completed_at
`;

export const VERSION_IMAGE_FIELDS = `
  id
  image_url
  s3_key
  original_image_url
  original_s3_key
  enhanced_image_url
  enhanced_s3_key
  rembg_image_url
  rembg_s3_key
  active_version
  is_ai_cleaned
  is_rembg_cleaned
  enhanced_at
  rembg_at
  reverted_at
  content_hash
  width
  height
  validation_warnings
  validation_errors
  quality_score
`;

/** item_variant_images has no width/height/validation columns. */
export const VARIANT_IMAGE_FIELDS = `
  id
  image_url
  s3_key
  original_image_url
  original_s3_key
  enhanced_image_url
  enhanced_s3_key
  rembg_image_url
  rembg_s3_key
  active_version
  is_ai_cleaned
  is_rembg_cleaned
  enhanced_at
  rembg_at
  reverted_at
  content_hash
`;

export const INSERT_JOB = `
  mutation InsertAiImageCleanupJob($object: ai_image_cleanup_jobs_insert_input!) {
    insert_ai_image_cleanup_jobs_one(object: $object) {
      ${JOB_FIELDS}
    }
  }
`;

export const INSERT_RESULTS = `
  mutation InsertAiImageCleanupResults($objects: [ai_image_cleanup_results_insert_input!]!) {
    insert_ai_image_cleanup_results(objects: $objects) {
      returning { ${RESULT_FIELDS} }
    }
  }
`;

export const DELETE_RESULTS_BY_IDS = `
  mutation DeleteAiImageCleanupResults($ids: [uuid!]!) {
    delete_ai_image_cleanup_results(where: { id: { _in: $ids } }) {
      affected_rows
    }
  }
`;

export const GET_JOB_WITH_RESULTS = `
  query GetAiImageCleanupJob($id: uuid!) {
    ai_image_cleanup_jobs_by_pk(id: $id) {
      ${JOB_FIELDS}
      item { id name }
      item_variant { id name }
      results(order_by: { created_at: asc }) {
        ${RESULT_FIELDS}
      }
    }
  }
`;

/**
 * Lean result fields for review lists: no confidence_signals JSON, no S3 keys.
 * `business_image.thumbnail` is the small WebP of the photo the item shows now
 * (the original while a result is still waiting for review).
 */
export const RESULT_LIST_FIELDS = `
  id
  job_id
  business_image_id
  item_variant_image_id
  rental_item_image_id
  kind
  original_image_url
  cleaned_image_url
  status
  error_message
  retry_of_result_id
  confidence_tier
  changes
  applied_at
  reverted_at
  created_at
  completed_at
  business_image { thumbnail thumbnail_status }
`;

/** Open statuses a business still has to act on (or wait for). */
export const PENDING_JOB_STATUSES = '[ready_for_review, failed, queued, processing]';

export const GET_PENDING_JOBS = `
  query GetPendingAiImageCleanupJobs($businessId: uuid!, $limit: Int!, $offset: Int!) {
    ai_image_cleanup_jobs(
      where: {
        business_id: { _eq: $businessId }
        status: { _in: ${PENDING_JOB_STATUSES} }
      }
      order_by: { created_at: desc }
      limit: $limit
      offset: $offset
    ) {
      id
      business_id
      item_id
      item_variant_id
      status
      mode
      source
      created_at
      updated_at
      item { id name }
      item_variant { id name }
      results(where: { status: { _in: [ready, failed] } }, order_by: { created_at: asc }) {
        ${RESULT_LIST_FIELDS}
      }
    }
    jobs_total: ai_image_cleanup_jobs_aggregate(
      where: {
        business_id: { _eq: $businessId }
        status: { _in: ${PENDING_JOB_STATUSES} }
        results: { status: { _in: [ready, failed] } }
      }
    ) {
      aggregate { count }
    }
  }
`;

/**
 * Count-only summary for /dashboard/actions: total ready + failed results and
 * the newest job, without loading every job and result.
 */
export const GET_PENDING_SUMMARY = `
  query GetPendingAiImageCleanupSummary($businessId: uuid!) {
    ai_image_cleanup_results_aggregate(
      where: {
        status: { _in: [ready, failed] }
        job: {
          business_id: { _eq: $businessId }
          status: { _in: ${PENDING_JOB_STATUSES} }
        }
      }
    ) {
      aggregate { count }
    }
    ai_image_cleanup_jobs(
      where: {
        business_id: { _eq: $businessId }
        status: { _in: ${PENDING_JOB_STATUSES} }
        results: { status: { _in: [ready, failed] } }
      }
      order_by: { created_at: desc }
      limit: 1
    ) {
      id
      item { id name }
      item_variant { id name }
    }
  }
`;

/** Results by id with their job owner, for accept-many. */
export const GET_RESULTS_BY_IDS = `
  query GetAiImageCleanupResultsByIds($ids: [uuid!]!) {
    ai_image_cleanup_results(where: { id: { _in: $ids } }) {
      ${RESULT_FIELDS}
      job { ${JOB_FIELDS} }
    }
  }
`;

/**
 * Review queue: open cleanup jobs on sale items (not variants, library or
 * rentals) and items with an AI proposal. Both lists are capped; the jobs list
 * uses idx_ai_image_cleanup_jobs_business_status and the proposal list uses
 * idx_items_business_proposal_pending_updated.
 */
export const GET_REVIEW_QUEUE_SOURCES = `
  query GetReviewQueueSources($businessId: uuid!, $cap: Int!) {
    ai_image_cleanup_jobs(
      where: {
        business_id: { _eq: $businessId }
        status: { _in: ${PENDING_JOB_STATUSES} }
        item_id: { _is_null: false }
        item_variant_id: { _is_null: true }
      }
      order_by: { updated_at: desc }
      limit: $cap
    ) {
      id
      item_id
      status
      updated_at
      results(
        where: { status: { _in: [queued, processing, ready, failed] } }
        order_by: { created_at: asc }
      ) {
        ${RESULT_LIST_FIELDS}
      }
    }
    proposal_items: items(
      where: {
        business_id: { _eq: $businessId }
        status: { _eq: active }
        _or: [
          { moderation_status: { _eq: proposal_pending } }
          {
            moderation_status: { _eq: approved }
            ai_reviews: { suggestion_resolution: { _eq: "pending" } }
          }
        ]
      }
      order_by: { updated_at: desc }
      limit: $cap
    ) {
      id
    }
  }
`;

/** Names, status, cover thumbnail and latest proposal for the queued items. */
export const GET_REVIEW_QUEUE_ITEMS = `
  query GetReviewQueueItems($ids: [uuid!]!) {
    items(where: { id: { _in: $ids } }) {
      id
      name
      business_id
      moderation_status
      updated_at
      item_images(order_by: { display_order: asc }, limit: 1) {
        image_url
        thumbnail
        thumbnail_status
      }
      ai_reviews(
        where: {
          _or: [
            { suggestion_resolution: { _eq: "pending" } }
            { status: { _eq: proposal }, suggestion_resolution: { _is_null: true } }
          ]
        }
        order_by: { created_at: desc }
        limit: 1
      ) {
        suggestion_resolution
        proposed_title
        proposed_description
        rubric
      }
    }
  }
`;

export const GET_RECENT_ACTIVITY = `
  query GetAiImageCleanupActivity($businessId: uuid!, $since: timestamptz!) {
    ai_image_cleanup_results(
      where: {
        job: { business_id: { _eq: $businessId } }
        applied_at: { _gte: $since }
        status: { _eq: accepted }
        reverted_at: { _is_null: true }
      }
      order_by: { applied_at: desc }
      limit: 20
    ) {
      ${RESULT_FIELDS}
      job { ${JOB_FIELDS} item { id name } item_variant { id name } }
    }
  }
`;

export const GET_OPEN_JOB_FOR_ITEM = `
  query GetOpenAiImageCleanupJob($itemId: uuid!) {
    ai_image_cleanup_jobs(
      where: {
        item_id: { _eq: $itemId }
        item_variant_id: { _is_null: true }
        status: { _in: [queued, processing, ready_for_review] }
      }
      limit: 1
    ) {
      id status
      item { moderation_status }
    }
  }
`;

export const GET_OPEN_JOB_FOR_VARIANT = `
  query GetOpenAiImageCleanupJobForVariant($variantId: uuid!) {
    ai_image_cleanup_jobs(
      where: {
        item_variant_id: { _eq: $variantId }
        status: { _in: [queued, processing, ready_for_review] }
      }
      limit: 1
    ) {
      id status
    }
  }
`;

export const GET_OPEN_JOB_FOR_ITEM_IMAGE = `
  query GetOpenCleanupJobForItemImage(
    $imageId: uuid!
    $kind: ai_image_cleanup_kind!
  ) {
    ai_image_cleanup_results(
      where: {
        business_image_id: { _eq: $imageId }
        kind: { _eq: $kind }
        status: { _in: [queued, processing, ready] }
        job: { status: { _in: [queued, processing, ready_for_review] } }
      }
      limit: 1
    ) {
      id
    }
  }
`;

export const GET_OPEN_JOB_FOR_VARIANT_IMAGE = `
  query GetOpenCleanupJobForVariantImage(
    $imageId: uuid!
    $kind: ai_image_cleanup_kind!
  ) {
    ai_image_cleanup_results(
      where: {
        item_variant_image_id: { _eq: $imageId }
        kind: { _eq: $kind }
        status: { _in: [queued, processing, ready] }
        job: { status: { _in: [queued, processing, ready_for_review] } }
      }
      limit: 1
    ) {
      id
    }
  }
`;

export const GET_OPEN_JOB_FOR_RENTAL_IMAGE = `
  query GetOpenCleanupJobForRentalImage(
    $imageId: uuid!
    $kind: ai_image_cleanup_kind!
  ) {
    ai_image_cleanup_results(
      where: {
        rental_item_image_id: { _eq: $imageId }
        kind: { _eq: $kind }
        status: { _in: [queued, processing, ready] }
        job: { status: { _in: [queued, processing, ready_for_review] } }
      }
      limit: 1
    ) {
      id
    }
  }
`;

export const GET_ITEM_IMAGES = `
  query GetItemImagesForCleanup($itemId: uuid!, $businessId: uuid!) {
    items_by_pk(id: $itemId) {
      id
      business_id
      name
      business { user_id }
    }
    item_images(
      where: {
        item_id: { _eq: $itemId }
        business_id: { _eq: $businessId }
      }
      order_by: [{ display_order: asc_nulls_last }, { created_at: asc }]
    ) {
      ${VERSION_IMAGE_FIELDS}
      is_url_imported
      item_id
      business_id
    }
  }
`;

export const GET_VARIANT_IMAGES = `
  query GetVariantImagesForCleanup($variantId: uuid!) {
    item_variants_by_pk(id: $variantId) {
      id
      name
      item_id
      item {
        id
        business_id
      }
    }
    item_variant_images(
      where: { item_variant_id: { _eq: $variantId } }
      order_by: [{ display_order: asc }, { created_at: asc }]
    ) {
      ${VARIANT_IMAGE_FIELDS}
      item_variant_id
    }
  }
`;

export const GET_ITEM_IMAGE_BY_ID = `
  query GetItemImageForCleanup($id: uuid!) {
    item_images_by_pk(id: $id) {
      ${VERSION_IMAGE_FIELDS}
      is_url_imported
      item_id
      business_id
    }
  }
`;

export const CHECK_URL_IMPORTED_SOURCE = `
  query CheckUrlImportedSource($where: item_url_imports_bool_exp!) {
    item_url_imports(where: $where, limit: 1) {
      id
    }
  }
`;

export const GET_RENTAL_IMAGE_BY_ID = `
  query GetRentalImageForCleanup($id: uuid!) {
    rental_item_images_by_pk(id: $id) {
      ${VERSION_IMAGE_FIELDS}
      rental_item_id
      business_id
    }
  }
`;

export const GET_RENTAL_ITEM_IDS_FOR_IMAGES = `
  query GetRentalItemIdsForImages($ids: [uuid!]!) {
    rental_item_images(where: { id: { _in: $ids } }) {
      rental_item_id
    }
  }
`;

export const FIND_ENHANCED_BY_HASH = `
  query FindEnhancedByContentHash($businessId: uuid!, $contentHash: String!) {
    item_images(
      where: {
        business_id: { _eq: $businessId }
        content_hash: { _eq: $contentHash }
        enhanced_image_url: { _is_null: false }
        is_ai_cleaned: { _eq: true }
      }
      limit: 1
    ) {
      ${VERSION_IMAGE_FIELDS}
    }
  }
`;

export const FIND_REMBG_BY_HASH = `
  query FindRembgByContentHash($businessId: uuid!, $contentHash: String!) {
    item_images(
      where: {
        business_id: { _eq: $businessId }
        content_hash: { _eq: $contentHash }
        rembg_image_url: { _is_null: false }
        is_rembg_cleaned: { _eq: true }
      }
      limit: 1
    ) {
      ${VERSION_IMAGE_FIELDS}
    }
  }
`;

export const GET_BUSINESS_AUTO_ENHANCE = `
  query GetBusinessAutoEnhance($businessId: uuid!) {
    businesses_by_pk(id: $businessId) {
      id
      auto_enhance_enabled
      ai_tokens
    }
  }
`;

export const UPDATE_BUSINESS_AUTO_ENHANCE = `
  mutation UpdateBusinessAutoEnhance($id: uuid!, $enabled: Boolean!) {
    update_businesses_by_pk(
      pk_columns: { id: $id }
      _set: { auto_enhance_enabled: $enabled }
    ) {
      id
      auto_enhance_enabled
    }
  }
`;

export const INC_JOB_TOKENS = `
  mutation IncAiCleanupJobTokens(
    $id: uuid!
    $reserved: Int!
    $consumed: Int!
    $refunded: Int!
    $nongiftable: Int!
  ) {
    update_ai_image_cleanup_jobs_by_pk(
      pk_columns: { id: $id }
      _inc: {
        tokens_reserved: $reserved
        tokens_consumed: $consumed
        tokens_refunded: $refunded
        nongiftable_reserved: $nongiftable
      }
    ) { id }
  }
`;

export const UPDATE_JOB = `
  mutation UpdateAiImageCleanupJob($id: uuid!, $_set: ai_image_cleanup_jobs_set_input!) {
    update_ai_image_cleanup_jobs_by_pk(pk_columns: { id: $id }, _set: $_set) {
      ${JOB_FIELDS}
    }
  }
`;

/** Finalize only if still processing — loses the race to append→queued safely. */
export const FINALIZE_JOB_IF_PROCESSING = `
  mutation FinalizeAiImageCleanupJobIfProcessing(
    $id: uuid!
    $_set: ai_image_cleanup_jobs_set_input!
  ) {
    update_ai_image_cleanup_jobs(
      where: { id: { _eq: $id }, status: { _eq: processing } }
      _set: $_set
    ) {
      affected_rows
    }
  }
`;

export const CLAIM_JOB = `
  mutation ClaimAiImageCleanupJob(
    $id: uuid!
    $updatedAt: timestamptz!
    $staleBefore: timestamptz!
  ) {
    update_ai_image_cleanup_jobs(
      where: {
        id: { _eq: $id }
        _or: [
          { status: { _eq: queued } }
          {
            status: { _eq: processing }
            updated_at: { _lt: $staleBefore }
          }
        ]
      }
      _set: { status: processing, updated_at: $updatedAt }
    ) {
      affected_rows
    }
  }
`;

export const CLAIM_STALE_PROCESSING_JOB = `
  mutation ClaimStaleProcessingAiImageCleanupJob(
    $id: uuid!
    $updatedAt: timestamptz!
    $staleBefore: timestamptz!
  ) {
    update_ai_image_cleanup_jobs(
      where: {
        id: { _eq: $id }
        status: { _eq: processing }
        updated_at: { _lt: $staleBefore }
      }
      _set: { status: processing, updated_at: $updatedAt }
    ) {
      affected_rows
    }
  }
`;

export const CLAIM_RESULT = `
  mutation ClaimAiImageCleanupResult(
    $id: uuid!
    $updatedAt: timestamptz!
    $staleBefore: timestamptz!
  ) {
    update_ai_image_cleanup_results(
      where: {
        id: { _eq: $id }
        _or: [
          { status: { _eq: queued } }
          {
            status: { _eq: processing }
            updated_at: { _lt: $staleBefore }
          }
        ]
      }
      _set: { status: processing, updated_at: $updatedAt }
    ) {
      affected_rows
    }
  }
`;

export const UPDATE_RESULT = `
  mutation UpdateAiImageCleanupResult($id: uuid!, $_set: ai_image_cleanup_results_set_input!) {
    update_ai_image_cleanup_results_by_pk(pk_columns: { id: $id }, _set: $_set) {
      ${RESULT_FIELDS}
    }
  }
`;

/** Separate from UPDATE_RESULT so a missing column can never block marking a result failed. */
export const UPDATE_RESULT_ERROR_DETAILS = `
  mutation UpdateAiImageCleanupResultErrorDetails($id: uuid!, $details: jsonb!) {
    update_ai_image_cleanup_results_by_pk(
      pk_columns: { id: $id }
      _set: { error_details: $details }
    ) {
      id
    }
  }
`;

export const FAIL_OPEN_RESULTS = `
  mutation FailOpenAiImageCleanupResults(
    $jobId: uuid!
    $updatedAt: timestamptz!
    $completedAt: timestamptz!
    $staleBefore: timestamptz!
    $errorMessage: String!
  ) {
    update_ai_image_cleanup_results(
      where: {
        job_id: { _eq: $jobId }
        _or: [
          { status: { _eq: queued } }
          {
            status: { _eq: processing }
            updated_at: { _lt: $staleBefore }
          }
        ]
      }
      _set: {
        status: failed
        error_message: $errorMessage
        updated_at: $updatedAt
        completed_at: $completedAt
      }
    ) {
      affected_rows
      returning { id kind }
    }
  }
`;

export const REJECT_ACTIONABLE_RESULTS = `
  mutation RejectActionableAiImageCleanupResults(
    $jobId: uuid!
    $updatedAt: timestamptz!
    $completedAt: timestamptz!
  ) {
    update_ai_image_cleanup_results(
      where: {
        job_id: { _eq: $jobId }
        status: { _in: [ready, failed] }
      }
      _set: {
        status: rejected
        updated_at: $updatedAt
        completed_at: $completedAt
      }
    ) {
      affected_rows
    }
  }
`;

export const UPDATE_ITEM_IMAGE = `
  mutation ApplyCleanedItemImage($id: uuid!, $_set: item_images_set_input!) {
    update_item_images_by_pk(pk_columns: { id: $id }, _set: $_set) {
      ${VERSION_IMAGE_FIELDS}
    }
  }
`;

export const UPDATE_VARIANT_IMAGE = `
  mutation ApplyCleanedVariantImage($id: uuid!, $_set: item_variant_images_set_input!) {
    update_item_variant_images_by_pk(pk_columns: { id: $id }, _set: $_set) {
      ${VARIANT_IMAGE_FIELDS}
    }
  }
`;

export const GET_VARIANT_IMAGE_BY_ID = `
  query GetVariantImageForCleanup($id: uuid!) {
    item_variant_images_by_pk(id: $id) {
      ${VARIANT_IMAGE_FIELDS}
    }
  }
`;

export const GET_VARIANT_IMAGE_BY_ID_WITH_OWNER = `
  query GetVariantImageForCleanupWithOwner($id: uuid!) {
    item_variant_images_by_pk(id: $id) {
      ${VARIANT_IMAGE_FIELDS}
      item_variant { item { business_id } }
    }
  }
`;

export const UPDATE_RENTAL_IMAGE = `
  mutation ApplyCleanedRentalImage($id: uuid!, $_set: rental_item_images_set_input!) {
    update_rental_item_images_by_pk(pk_columns: { id: $id }, _set: $_set) {
      ${VERSION_IMAGE_FIELDS}
    }
  }
`;

export const GET_RESULT = `
  query GetAiImageCleanupResult($id: uuid!) {
    ai_image_cleanup_results_by_pk(id: $id) {
      ${RESULT_FIELDS}
      job {
        ${JOB_FIELDS}
        item { id name }
        item_variant { id name }
      }
    }
  }
`;

export const GET_BUSINESS_USER = `
  query GetBusinessOwnerUser($businessId: uuid!) {
    businesses_by_pk(id: $businessId) {
      id
      user_id
      auto_enhance_enabled
      user { id preferred_language }
    }
  }
`;

export const INSERT_SITE_EVENT = `
  mutation InsertEnhancementSiteEvent($object: site_events_insert_input!) {
    insert_site_events_one(object: $object) {
      id
    }
  }
`;
