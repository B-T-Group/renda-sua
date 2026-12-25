export const GET_IMAGES_FOR_ATTESTATION = `
  query GetImagesForAttestation($businessId: uuid!, $ids: [uuid!]!) {
    item_images(
      where: { business_id: { _eq: $businessId }, id: { _in: $ids } }
    ) {
      id
      item_id
      image_url
      s3_key
      original_s3_key
      content_hash
      width
      height
      quality_score
      validation_errors
      validation_warnings
      is_ai_cleaned
    }
  }
`;

export const UPSERT_LISTING_ATTESTATION = `
  mutation UpsertListingAttestation(
    $itemId: uuid!
    $businessId: uuid!
    $fingerprint: String!
    $verdict: String!
    $reason: String
    $alignmentScore: numeric
    $rubric: jsonb!
    $issues: jsonb!
    $suggestions: jsonb!
    $confidence: jsonb!
    $vettedSnapshot: jsonb!
    $promptVersion: String!
    $expiresAt: timestamptz!
    $now: timestamptz!
  ) {
    insert_item_ai_listing_attestations_one(
      object: {
        item_id: $itemId
        business_id: $businessId
        fingerprint: $fingerprint
        verdict: $verdict
        reason: $reason
        alignment_score: $alignmentScore
        rubric: $rubric
        issues: $issues
        suggestions: $suggestions
        suggestion_decisions: {}
        confidence: $confidence
        vetted_snapshot: $vettedSnapshot
        prompt_version: $promptVersion
        expires_at: $expiresAt
        used_at: null
        updated_at: $now
      }
      on_conflict: {
        constraint: item_ai_listing_attestations_item_id_key
        update_columns: [
          fingerprint
          verdict
          reason
          alignment_score
          rubric
          issues
          suggestions
          suggestion_decisions
          confidence
          vetted_snapshot
          prompt_version
          expires_at
          used_at
          updated_at
        ]
      }
    ) {
      id
      expires_at
    }
  }
`;

export const GET_ATTESTATION_BY_ITEM_ID = `
  query GetListingAttestationByItemId($itemId: uuid!) {
    item_ai_listing_attestations(
      where: { item_id: { _eq: $itemId } }
      limit: 1
    ) {
      id
      item_id
      business_id
      fingerprint
      verdict
      reason
      alignment_score
      rubric
      issues
      suggestions
      suggestion_decisions
      confidence
      vetted_snapshot
      prompt_version
      expires_at
      used_at
      created_at
      updated_at
    }
  }
`;

export const UPDATE_ATTESTATION_DECISIONS = `
  mutation UpdateAttestationDecisions(
    $id: uuid!
    $fingerprint: String!
    $vettedSnapshot: jsonb!
    $suggestionDecisions: jsonb!
    $now: timestamptz!
  ) {
    update_item_ai_listing_attestations_by_pk(
      pk_columns: { id: $id }
      _set: {
        fingerprint: $fingerprint
        vetted_snapshot: $vettedSnapshot
        suggestion_decisions: $suggestionDecisions
        updated_at: $now
      }
    ) {
      id
    }
  }
`;

export const CONSUME_ATTESTATION_IF_UNUSED = `
  mutation ConsumeAttestationIfUnused($id: uuid!, $now: timestamptz!) {
    update_item_ai_listing_attestations(
      where: { id: { _eq: $id }, used_at: { _is_null: true } }
      _set: { used_at: $now, updated_at: $now }
    ) {
      affected_rows
    }
  }
`;

export const GET_ITEM_FOR_FAST_PATH = `
  query GetItemForFastPath($id: uuid!) {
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
      is_used
      dimensions
      item_sub_category {
        id
        name
        item_category {
          id
          name
        }
      }
      brand {
        id
        name
      }
      business {
        user_id
        name
      }
      item_images(order_by: { display_order: asc }) {
        id
        image_url
        display_order
        s3_key
        original_s3_key
        content_hash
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

export const GET_DRAFT_ITEM_OWNERSHIP = `
  query GetDraftItemOwnership($itemId: uuid!) {
    items_by_pk(id: $itemId) {
      id
      business_id
      moderation_status
      name
      description
    }
  }
`;

export const UPDATE_DRAFT_ITEM_FIELDS = `
  mutation UpdateDraftItemFields(
    $itemId: uuid!
    $businessId: uuid!
    $changes: items_set_input!
  ) {
    update_items(
      where: {
        id: { _eq: $itemId }
        business_id: { _eq: $businessId }
        moderation_status: { _eq: draft }
      }
      _set: $changes
    ) {
      affected_rows
      returning {
        id
        name
        description
      }
    }
  }
`;

export const GET_DRAFT_CLEANUP_STATE = `
  query GetDraftCleanupState($itemId: uuid!) {
    ai_image_cleanup_jobs(
      where: {
        item_id: { _eq: $itemId }
        item_variant_id: { _is_null: true }
        status: { _in: [queued, processing, ready_for_review] }
      }
      order_by: { created_at: desc }
      limit: 1
    ) {
      id
      status
      results(where: { status: { _eq: ready } }) {
        id
        business_image_id
        original_image_url
        cleaned_image_url
        confidence_tier
        status
      }
    }
  }
`;
