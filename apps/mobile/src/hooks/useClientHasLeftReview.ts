import { gql, useQuery } from '@apollo/client';
import {
  CLIENT_REVIEW_RATING_TYPES,
  hasClientLeftReview,
} from '../utils/customerActivationVisibility';

/**
 * Limit-1 existence check: has this user left a client review?
 *
 * Backed by `idx_ratings_rater_user_id` on `ratings.rater_user_id`.
 * Hasura already lets an authenticated user select their own rows
 * (`rater_user_id = X-Hasura-User-Id`) and allows aggregations; this
 * query only asks for `id` of one matching row. No permission or
 * schema change is required.
 *
 * Enable only after we know the client has placed an order.
 */
export const HAS_CLIENT_LEFT_REVIEW = gql`
  query HasClientLeftReview($raterUserId: uuid!, $types: [rating_type_enum!]!) {
    ratings(
      where: {
        rater_user_id: { _eq: $raterUserId }
        rating_type: { _in: $types }
      }
      limit: 1
    ) {
      id
    }
  }
`;

export function useClientHasLeftReview(
  enabled: boolean,
  raterUserId?: string | null
) {
  const skip = !enabled || !raterUserId;
  const { data, loading, error } = useQuery(HAS_CLIENT_LEFT_REVIEW, {
    variables: { raterUserId, types: [...CLIENT_REVIEW_RATING_TYPES] },
    skip,
    fetchPolicy: 'network-only',
  });

  return {
    hasLeftReview: hasClientLeftReview(data?.ratings ?? []),
    // Stay in loading when the probe should run but we do not yet have a user id,
    // so the checklist cannot flash "Leave a review" as unchecked.
    loading: enabled && (skip || loading),
    error: skip ? null : error?.message ?? null,
  };
}
