export const TOUCH_MERCHANT_PRESENCE = `
  mutation TouchMerchantPresence(
    $scopeId: uuid!
    $businessId: uuid!
    $locationId: uuid
    $cutoff: timestamptz!
  ) {
    insert_merchant_presence_one(
      object: {
        scope_id: $scopeId
        business_id: $businessId
        business_location_id: $locationId
        last_active_at: "now()"
      }
      on_conflict: {
        constraint: merchant_presence_pkey
        update_columns: [business_id, last_active_at]
        where: {
          hidden: { _eq: false }
          _or: [
            { last_active_at: { _is_null: true } }
            { last_active_at: { _lt: $cutoff } }
            { business_id: { _neq: $businessId } }
          ]
        }
      }
    ) {
      scope_id
    }
  }
`;

export const READ_MERCHANT_PRESENCE = `
  query ReadMerchantPresence($scopeIds: [uuid!]!, $configKey: String!, $withConfig: Boolean!) {
    merchant_presence(where: { scope_id: { _in: $scopeIds } }) {
      business_id
      business_location_id
      last_active_at
      hidden
    }
    application_configurations(
      where: {
        config_key: { _eq: $configKey }
        status: { _eq: "active" }
        country_code: { _is_null: true }
      }
      limit: 1
    ) @include(if: $withConfig) {
      number_value
    }
  }
`;

export const READ_MERCHANT_PRESENCE_VISIBILITY = `
  query ReadMerchantPresenceVisibility($businessId: uuid!) {
    merchant_presence_by_pk(scope_id: $businessId) {
      hidden
    }
  }
`;

export const SET_MERCHANT_PRESENCE_VISIBILITY = `
  mutation SetMerchantPresenceVisibility($businessId: uuid!, $hidden: Boolean!) {
    insert_merchant_presence_one(
      object: { scope_id: $businessId, business_id: $businessId, hidden: $hidden }
      on_conflict: { constraint: merchant_presence_pkey, update_columns: [hidden] }
    ) {
      hidden
    }
  }
`;
