import { REJECTION_RECORD_ROOTS, REJECTION_RECORD_VARS } from '../item-appeals/item-recovery.queries';
export const ITEM_FOR_AI_REVIEW = `
  query ItemForAiReview($id: uuid!) {
    items_by_pk(id: $id) {
      id
      name
      description
      price
      currency
      business_id
      moderation_status
      ai_review_version
      is_active
      business {
        user_id
        name
      }
      item_images(order_by: { display_order: asc }) {
        id
        image_url
        display_order
        width
        height
        validation_errors
        validation_warnings
        quality_score
        is_ai_cleaned
      }
    }
  }
`;

export const GET_ITEM_MODERATION_STATUS = `
  query GetItemModerationStatus($id: uuid!) {
    items_by_pk(id: $id) {
      id
      moderation_status
      ai_review_version
    }
  }
`;

export const GET_OPEN_CLEANUP_JOB_FOR_ITEM = `
  query GetOpenAiImageCleanupJobForAiReview($itemId: uuid!) {
    ai_image_cleanup_jobs(
      where: {
        item_id: { _eq: $itemId }
        item_variant_id: { _is_null: true }
        status: { _in: [queued, processing, ready_for_review] }
      }
      limit: 1
    ) {
      id
      status
    }
  }
`;

export const INSERT_AI_REVIEW_RUNNING = `
  mutation InsertAiReviewRunning(
    $itemId: uuid!
    $reviewVersion: Int!
    $promptVersion: String!
    $inputSnapshot: jsonb
  ) {
    insert_item_ai_reviews_one(
      object: {
        item_id: $itemId
        status: running
        review_version: $reviewVersion
        prompt_version: $promptVersion
        input_snapshot: $inputSnapshot
      }
    ) {
      id
    }
  }
`;

export const COMPLETE_AI_REVIEW = `
  mutation CompleteAiReview(
    $id: uuid!
    $status: item_ai_review_status!
    $decisionReason: String
    $alignmentScore: numeric
    $rubric: jsonb
    $rawModelResponse: jsonb
    $proposedTitle: String
    $proposedDescription: String
    $rejectionFields: [String!]
    $modelMeta: jsonb
    $completedAt: timestamptz!
    $suggestionResolution: String
  ) {
    update_item_ai_reviews_by_pk(
      pk_columns: { id: $id }
      _set: {
        status: $status
        decision_reason: $decisionReason
        alignment_score: $alignmentScore
        rubric: $rubric
        raw_model_response: $rawModelResponse
        proposed_title: $proposedTitle
        proposed_description: $proposedDescription
        rejection_fields: $rejectionFields
        model_meta: $modelMeta
        completed_at: $completedAt
        suggestion_resolution: $suggestionResolution
      }
    ) {
      id
    }
  }
`;

export const RESOLVE_AI_REVIEW_SUGGESTIONS = `
  mutation ResolveAiReviewSuggestions(
    $id: uuid!
    $resolution: String!
    $resolvedAt: timestamptz!
  ) {
    update_item_ai_reviews_by_pk(
      pk_columns: { id: $id }
      _set: {
        suggestion_resolution: $resolution
        suggestion_resolved_at: $resolvedAt
      }
    ) {
      id
    }
  }
`;

export const SET_ITEM_AI_REVIEWING = `
  mutation SetItemAiReviewing($id: uuid!) {
    update_items(
      where: {
        id: { _eq: $id }
        moderation_status: { _in: [pending, rejected, proposal_pending] }
      }
      _set: { moderation_status: ai_reviewing, is_active: false }
      _inc: { ai_review_version: 1 }
    ) {
      returning {
        id
        ai_review_version
        moderation_status
      }
    }
  }
`;

export const APPLY_ITEM_MODERATION = `
  mutation ApplyItemModeration(
    $id: uuid!
    $status: item_moderation_status!
    $rejectionCategory: item_rejection_category
    $isActive: Boolean!
    $moderatedAt: timestamptz!
    $moderatorId: uuid
    $source: String!
    $aiReviewedAt: timestamptz
  ) {
    update_items_by_pk(
      pk_columns: { id: $id }
      _set: {
        moderation_status: $status
        is_active: $isActive
        moderated_at: $moderatedAt
        moderated_by_user_id: $moderatorId
        moderation_source: $source
        ai_reviewed_at: $aiReviewedAt
        rejection_category: $rejectionCategory
      }
    ) {
      id
    }
  }
`;

/** AI worker only: never overwrite admin/business decisions mid-flight. */
export const APPLY_ITEM_MODERATION_IF_AI_REVIEWING = `
  mutation ApplyItemModerationIfAiReviewing(
    $id: uuid!
    $status: item_moderation_status!
    $rejectionCategory: item_rejection_category
    $isActive: Boolean!
    $moderatedAt: timestamptz!
    $source: String!
    $aiReviewedAt: timestamptz
  ) {
    update_items(
      where: {
        id: { _eq: $id }
        moderation_status: { _eq: ai_reviewing }
      }
      _set: {
        moderation_status: $status
        is_active: $isActive
        moderated_at: $moderatedAt
        moderated_by_user_id: null
        moderation_source: $source
        ai_reviewed_at: $aiReviewedAt
        rejection_category: $rejectionCategory
      }
    ) {
      affected_rows
      returning { id }
    }
  }
`;

/** Admin force-reject: item flip + rejection record + audit in one transaction. */
export const REJECT_ITEM_WITH_RECORD = `
  mutation RejectItemWithRecord(
    $id: uuid!
    $rejectionCategory: item_rejection_category!
    $moderatedAt: timestamptz!
    $moderatorId: uuid${REJECTION_RECORD_VARS}
  ) {
    update_items_by_pk(
      pk_columns: { id: $id }
      _set: {
        moderation_status: rejected
        is_active: false
        moderated_at: $moderatedAt
        moderated_by_user_id: $moderatorId
        moderation_source: "admin"
        ai_reviewed_at: null
        rejection_category: $rejectionCategory
        current_rejection_id: $rejectionId
      }
    ) {
      id
    }${REJECTION_RECORD_ROOTS}
  }
`;

/**
 * AI worker reject, only while still ai_reviewing, with its rejection record in the
 * same transaction. When the guard matches no row the record insert fails the DB
 * check (item_rejections_require_current) and the whole mutation rolls back.
 */
export const REJECT_ITEM_IF_AI_REVIEWING_WITH_RECORD = `
  mutation RejectItemIfAiReviewingWithRecord(
    $id: uuid!
    $rejectionCategory: item_rejection_category!
    $moderatedAt: timestamptz!${REJECTION_RECORD_VARS}
  ) {
    update_items(
      where: { id: { _eq: $id }, moderation_status: { _eq: ai_reviewing } }
      _set: {
        moderation_status: rejected
        is_active: false
        moderated_at: $moderatedAt
        moderated_by_user_id: null
        moderation_source: "ai"
        ai_reviewed_at: $moderatedAt
        rejection_category: $rejectionCategory
        current_rejection_id: $rejectionId
      }
    ) {
      affected_rows
    }${REJECTION_RECORD_ROOTS}
  }
`;

export const RESET_ITEM_PENDING = `
  mutation ResetItemPending($id: uuid!) {
    update_items_by_pk(
      pk_columns: { id: $id }
      _set: {
        moderation_status: pending
        is_active: false
        moderated_at: null
        moderated_by_user_id: null
        moderation_source: null
      }
    ) {
      id
    }
  }
`;

/** Only reset when still claimed by AI — never unpublish finalized items. */
export const RESET_ITEM_PENDING_IF_AI_REVIEWING = `
  mutation ResetItemPendingIfAiReviewing($id: uuid!) {
    update_items(
      where: {
        id: { _eq: $id }
        moderation_status: { _eq: ai_reviewing }
      }
      _set: {
        moderation_status: pending
        is_active: false
        moderated_at: null
        moderated_by_user_id: null
        moderation_source: null
      }
    ) {
      affected_rows
      returning { id }
    }
  }
`;

export const UPDATE_ITEM_COPY = `
  mutation UpdateItemCopy($id: uuid!, $_set: items_set_input!) {
    update_items_by_pk(pk_columns: { id: $id }, _set: $_set) {
      id
    }
  }
`;

/**
 * Keeps the stock rows that mirror the item's catalog price in step with it.
 * Only rows still at the old price are touched (per-location prices the seller
 * set on purpose, and variant overrides, are left alone).
 */
export const SYNC_INVENTORY_PRICE_FOR_ITEM = `
  mutation SyncInventoryPriceForItem(
    $itemId: uuid!
    $oldPrice: numeric!
    $newPrice: numeric!
  ) {
    update_business_inventory(
      where: {
        item_id: { _eq: $itemId }
        item_variant_id: { _is_null: true }
        selling_price: { _eq: $oldPrice }
      }
      _set: { selling_price: $newPrice }
    ) {
      affected_rows
    }
  }
`;

export const GET_AI_PROPOSAL_FOR_ITEM = `
  query GetAiProposalForItem($itemId: uuid!) {
    items_by_pk(id: $itemId) {
      id
      name
      description
      price
      currency
      business_id
      moderation_status
      is_active
      business { user_id name }
      item_images(order_by: { display_order: asc }) {
        id
        image_url
        display_order
      }
    }
    item_ai_reviews(
      where: {
        item_id: { _eq: $itemId }
        _or: [
          { suggestion_resolution: { _eq: "pending" } }
          { status: { _eq: proposal }, suggestion_resolution: { _is_null: true } }
        ]
      }
      order_by: { created_at: desc }
      limit: 1
    ) {
      id
      item_id
      status
      suggestion_resolution
      suggestion_resolved_at
      decision_reason
      proposed_title
      proposed_description
      rejection_fields
      rubric
      raw_model_response
      created_at
      completed_at
    }
  }
`;

export const LATEST_AI_REVIEW_FOR_ITEM = `
  query LatestAiReviewForItem($itemId: uuid!) {
    item_ai_reviews(
      where: { item_id: { _eq: $itemId } }
      order_by: { created_at: desc }
      limit: 1
    ) {
      id
      status
      decision_reason
      proposed_title
      proposed_description
      rejection_fields
      completed_at
      created_at
    }
  }
`;

export const AI_REVIEWS_ADMIN_LIST = `
  query AiReviewsAdminList(
    $where: item_ai_reviews_bool_exp!
    $limit: Int!
    $offset: Int!
  ) {
    item_ai_reviews(
      where: $where
      order_by: { created_at: desc }
      limit: $limit
      offset: $offset
    ) {
      id
      item_id
      status
      decision_reason
      alignment_score
      prompt_version
      admin_feedback
      admin_override_action
      model_meta
      created_at
      completed_at
      item {
        id
        name
        description
        moderation_status
        business { id name user_id }
        item_images(order_by: { display_order: asc }, limit: 1) {
          id
          image_url
          display_url
        }
      }
    }
    item_ai_reviews_aggregate(where: $where) {
      aggregate { count }
    }
  }
`;

export const AI_REVIEW_BY_PK = `
  query AiReviewByPk($id: uuid!) {
    item_ai_reviews_by_pk(id: $id) {
      id
      item_id
      status
      decision_reason
      alignment_score
      rubric
      input_snapshot
      raw_model_response
      proposed_title
      proposed_description
      rejection_fields
      model_meta
      prompt_version
      review_version
      admin_feedback
      admin_feedback_notes
      admin_feedback_by_user_id
      admin_feedback_at
      admin_override_action
      created_at
      completed_at
      item {
        id
        name
        description
        moderation_status
        business { id name user_id }
        item_images(order_by: { display_order: asc }) {
          id
          image_url
          display_url
          display_order
        }
      }
    }
  }
`;

export const SET_AI_REVIEW_FEEDBACK = `
  mutation SetAiReviewFeedback(
    $id: uuid!
    $feedback: item_ai_admin_feedback!
    $notes: String
    $userId: uuid!
    $at: timestamptz!
  ) {
    update_item_ai_reviews_by_pk(
      pk_columns: { id: $id }
      _set: {
        admin_feedback: $feedback
        admin_feedback_notes: $notes
        admin_feedback_by_user_id: $userId
        admin_feedback_at: $at
      }
    ) {
      id
    }
  }
`;

export const SET_AI_REVIEW_OVERRIDE = `
  mutation SetAiReviewOverride(
    $id: uuid!
    $action: item_ai_override_action!
  ) {
    update_item_ai_reviews_by_pk(
      pk_columns: { id: $id }
      _set: { admin_override_action: $action }
    ) {
      id
    }
  }
`;

export const INSERT_OWNER_MESSAGE = `
  mutation InsertSaleItemOwnerMessage(
    $userId: uuid!
    $itemId: uuid!
    $message: String!
  ) {
    insert_user_messages_one(
      object: {
        user_id: $userId
        entity_type: sale_item
        entity_id: $itemId
        message: $message
        message_type: AI_ITEM_PROPOSAL
      }
    ) {
      id
    }
  }
`;

/** Stale ai_reviewing rows older than $staleBefore (sweeper). */
export const STALE_AI_REVIEWING_ITEMS = `
  query StaleAiReviewingItems($staleBefore: timestamptz!, $limit: Int!) {
    items(
      where: {
        moderation_status: { _eq: ai_reviewing }
        status: { _eq: active }
        updated_at: { _lt: $staleBefore }
      }
      order_by: { updated_at: asc }
      limit: $limit
    ) {
      id
      name
      updated_at
    }
  }
`;

export const OPEN_CLEANUP_JOBS_FOR_ITEMS = `
  query OpenCleanupJobsForItems($itemIds: [uuid!]!) {
    ai_image_cleanup_jobs(
      where: {
        item_id: { _in: $itemIds }
        item_variant_id: { _is_null: true }
        status: { _in: [queued, processing, ready_for_review] }
      }
    ) {
      id
      item_id
      status
      updated_at
    }
  }
`;

export const TOUCH_ITEM_UPDATED_AT = `
  mutation TouchItemUpdatedAt($id: uuid!, $updatedAt: timestamptz!) {
    update_items(
      where: {
        id: { _eq: $id }
        moderation_status: { _eq: ai_reviewing }
      }
      _set: { updated_at: $updatedAt }
    ) {
      affected_rows
    }
  }
`;

export const FAIL_RUNNING_AI_REVIEWS_FOR_ITEM = `
  mutation FailRunningAiReviewsForItem(
    $itemId: uuid!
    $decisionReason: String!
    $completedAt: timestamptz!
  ) {
    update_item_ai_reviews(
      where: { item_id: { _eq: $itemId }, status: { _eq: running } }
      _set: {
        status: failed
        decision_reason: $decisionReason
        completed_at: $completedAt
      }
    ) {
      affected_rows
    }
  }
`;

export const APPLY_FAST_PATH_APPROVAL_IF_PENDING_OR_REVIEWING = `
  mutation ApplyFastPathApprovalIfPendingOrReviewing(
    $id: uuid!
    $moderatedAt: timestamptz!
    $source: String!
    $aiReviewedAt: timestamptz!
  ) {
    update_items(
      where: {
        id: { _eq: $id }
        moderation_status: { _in: [pending, ai_reviewing] }
      }
      _set: {
        moderation_status: approved
        rejection_category: null
        is_active: true
        moderated_at: $moderatedAt
        moderation_source: $source
        ai_reviewed_at: $aiReviewedAt
      }
    ) {
      affected_rows
    }
  }
`;
