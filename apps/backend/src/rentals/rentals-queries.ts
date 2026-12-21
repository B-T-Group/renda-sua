export const GET_LISTING_FOR_REQUEST = `
  query GetRentalListingForRequest($id: uuid!) {
    rental_location_listings_by_pk(id: $id) {
      id
      is_active
      deleted_at
      moderation_status
      min_rental_hours
      max_rental_hours
      units_available
      base_price_per_hour
      base_price_per_day
      offers_hourly
      offers_daily
      security_deposit_amount
      weekly_availability(order_by: { weekday: asc }) {
        weekday
        is_available
        start_time
        end_time
      }
      rental_item {
        id
        name
        business_id
        currency
        operation_mode
        is_active
        deleted_at
        business { id user_id is_verified can_accept_orders is_storefront_visible }
      }
      business_location_id
      business_location {
        name
        is_active
        mobile_payment_phone { is_verified }
        address { country }
      }
    }
  }
`;

export const LIST_RENTAL_CATEGORIES = `
  query ListRentalCategories {
    rental_categories(
      where: { is_active: { _eq: true } }
      order_by: [{ display_order: asc }, { name: asc }]
    ) {
      id
      name
      slug
      display_order
    }
  }
`;

export const INSERT_RENTAL_CATEGORY = `
  mutation InsertRentalCategory($object: rental_categories_insert_input!) {
    insert_rental_categories_one(object: $object) {
      id
      name
      slug
      display_order
    }
  }
`;

export const FIND_RENTAL_CATEGORY_BY_SLUG = `
  query FindRentalCategoryBySlug($slug: String!) {
    rental_categories(where: { slug: { _eq: $slug } }, limit: 1) {
      id
      name
      slug
      display_order
    }
  }
`;

export const FIND_RENTAL_CATEGORY_BY_NAME = `
  query FindRentalCategoryByName($name: String!) {
    rental_categories(where: { name: { _ilike: $name } }, limit: 1) {
      id
      name
      slug
      display_order
    }
  }
`;

export const LIST_PUBLIC_RENTAL_LISTINGS = `
  query ListPublicRentalListings(
    $where: rental_location_listings_bool_exp!
    $order_by: [rental_location_listings_order_by!]!
  ) {
    rental_location_listings(where: $where, order_by: $order_by) {
      id
      base_price_per_hour
      base_price_per_day
      offers_hourly
      offers_daily
      security_deposit_amount
      reservation_fee_enabled
      min_rental_hours
      max_rental_hours
      units_available
      pickup_instructions
      dropoff_instructions
      updated_at
      weekly_availability(order_by: { weekday: asc }) {
        weekday
        is_available
        start_time
        end_time
      }
      rental_item {
        id
        name
        description
        tags
        currency
        operation_mode
        rental_category {
          id
          name
        }
        rental_item_images(order_by: { display_order: asc }) {
          id
          display_url
          thumbnail
          thumbnail_status
          image_url
          alt_text
        }
        business {
          id
          name
          is_verified
          can_accept_orders
          is_storefront_visible
        }
      }
      business_location {
        id
        name
        is_active
        mobile_payment_phone { is_verified }
        address {
          id
          address_line_1
          address_line_2
          city
          state
          postal_code
          country
          latitude
          longitude
        }
      }
    }
  }
`;

export const GET_PUBLIC_RENTAL_LISTING_BY_PK = `
  query GetPublicRentalListingByPk($id: uuid!) {
    rental_location_listings_by_pk(id: $id) {
      id
      is_active
      deleted_at
      moderation_status
      base_price_per_hour
      base_price_per_day
      offers_hourly
      offers_daily
      security_deposit_amount
      reservation_fee_enabled
      min_rental_hours
      max_rental_hours
      units_available
      pickup_instructions
      dropoff_instructions
      updated_at
      weekly_availability(order_by: { weekday: asc }) {
        weekday
        is_available
        start_time
        end_time
      }
      rental_item {
        id
        name
        description
        tags
        currency
        operation_mode
        deleted_at
        rental_category {
          id
          name
        }
        rental_item_images(order_by: { display_order: asc }) {
          id
          display_url
          thumbnail
          thumbnail_status
          image_url
          alt_text
        }
        business {
          id
          name
          is_verified
          can_accept_orders
          is_storefront_visible
        }
      }
      business_location {
        id
        name
        is_active
        mobile_payment_phone { is_verified }
        address {
          id
          address_line_1
          address_line_2
          city
          state
          postal_code
          country
          latitude
          longitude
        }
      }
    }
  }
`;

export const INSERT_RENTAL_REQUEST = `
  mutation InsertRentalRequest($object: rental_requests_insert_input!) {
    insert_rental_requests_one(object: $object) {
      id
      status
      rental_selection_windows
    }
  }
`;

export const GET_RENTAL_REQUEST_FULL = `
  query GetRentalRequestFull($id: uuid!) {
    rental_requests_by_pk(id: $id) {
      id
      client_id
      status
      rental_selection_windows
      rental_pricing_snapshot
      rental_location_listing_id
      units_requested
      inspection_policy_version
      edit_version
      quoted_total
      price_change_seen_at
      change_summary
      client_request_note
      expires_at
      created_at
      requested_start_at
      requested_end_at
      respond_by
      rental_location_listing {
        id
        units_available
        base_price_per_hour
        base_price_per_day
        offers_hourly
        offers_daily
        block_min_hours: min_rental_hours
        block_max_hours: max_rental_hours
        security_deposit_amount
        reservation_fee_enabled
        weekly_availability(order_by: { weekday: asc }) {
          weekday
          is_available
          start_time
          end_time
        }
          rental_item {
          id
          business_id
          rental_category_id
          currency
          is_active
          name
          business { name user_id }
        }
        business_location {
          address { country }
        }
      }
      client { id user_id }
      rental_booking {
        id
        booking_number
        status
        contract_expires_at
      }
    }
  }
`;

/** One row per request (UNIQUE rental_request_id); explicit fetch avoids missing nested booking. */
export const GET_RENTAL_BOOKING_BY_RENTAL_REQUEST_ID = `
  query GetRentalBookingByRentalRequestId($rid: uuid!) {
    rental_bookings(where: { rental_request_id: { _eq: $rid } }, limit: 1) {
      id
      booking_number
      status
      contract_expires_at
    }
  }
`;

export const UPDATE_RENTAL_REQUEST_RESPOND = `
  mutation UpdateRentalRequestRespond(
    $id: uuid!
    $status: rental_request_status_enum!
    $snapshot: jsonb
    $note: String
    $unavailableReasonCode: String
    $requestExpiresAt: timestamptz
    $respondedAt: timestamptz!
    $userId: uuid!
  ) {
    update_rental_requests(
      where: { id: { _eq: $id }, status: { _eq: pending } }
      _set: {
        status: $status
        rental_pricing_snapshot: $snapshot
        business_response_note: $note
        unavailable_reason_code: $unavailableReasonCode
        expires_at: $requestExpiresAt
        responded_at: $respondedAt
        responded_by_user_id: $userId
        price_change_seen_at: null
      }
    ) {
      affected_rows
    }
  }
`;

export const UPDATE_RENTAL_REQUEST_RESPOND_CAS = `
  mutation UpdateRentalRequestRespondCas(
    $id: uuid!
    $version: Int!
    $status: rental_request_status_enum!
    $snapshot: jsonb
    $note: String
    $unavailableReasonCode: String
    $requestExpiresAt: timestamptz
    $respondedAt: timestamptz!
    $userId: uuid!
  ) {
    update_rental_requests(
      where: { id: { _eq: $id }, status: { _eq: pending }, edit_version: { _eq: $version } }
      _set: {
        status: $status
        rental_pricing_snapshot: $snapshot
        business_response_note: $note
        unavailable_reason_code: $unavailableReasonCode
        expires_at: $requestExpiresAt
        responded_at: $respondedAt
        responded_by_user_id: $userId
        price_change_seen_at: null
      }
    ) {
      affected_rows
    }
  }
`;

export const APPLY_RENTAL_REQUEST_EDIT = `
  mutation ApplyRentalRequestEdit(
    $requestId: uuid!
    $clientId: uuid!
    $actorId: uuid!
    $expectedVersion: Int!
    $windows: jsonb!
    $units: Int!
    $note: String
    $changeSummary: jsonb!
    $now: timestamptz!
    $confirmedAmount: numeric
    $confirmedCurrency: String
  ) {
    apply_rental_request_edit(
      args: {
        p_request_id: $requestId
        p_client_id: $clientId
        p_actor: $actorId
        p_expected_version: $expectedVersion
        p_windows: $windows
        p_units: $units
        p_note: $note
        p_change_summary: $changeSummary
        p_now: $now
        p_confirmed_amount: $confirmedAmount
        p_confirmed_currency: $confirmedCurrency
      }
    ) {
      id
      version
      quoted_total
    }
  }
`;

export const GET_MODIFY_REQUEST_FLAG = `
  query GetModifyRequestFlag {
    application_configurations(
      where: { config_key: { _eq: "rentals_modify_request_enabled" }, status: { _eq: "active" } }
    ) {
      boolean_value
      country_code
    }
  }
`;

export const LIST_TAKEN_RENTAL_BOOKING_WINDOWS = `
  query ListTakenRentalBookingWindows($listingId: uuid!, $now: timestamptz!) {
    rental_booking_windows(
      where: {
        rental_booking: {
          rental_location_listing_id: { _eq: $listingId }
          _or: [
            { status: { _in: [reserved, confirmed, active, awaiting_return] } }
            {
              _and: [
                { status: { _eq: proposed } }
                { contract_expires_at: { _gt: $now } }
              ]
            }
          ]
        }
      }
      order_by: { start_at: asc }
    ) {
      start_at
      end_at
      blocked_end_at
      rental_booking {
        id
        status
        units_booked
      }
    }
  }
`;

/** Windows overlapping [start, end) with booking units (for peak concurrent capacity). */
export const LIST_OVERLAPPING_BOOKING_WINDOWS = `
  query ListOverlappingBookingWindows(
    $listingId: uuid!
    $start: timestamptz!
    $end: timestamptz!
    $now: timestamptz!
  ) {
    rental_booking_windows(
      where: {
        start_at: { _lt: $end }
        blocked_end_at: { _gt: $start }
        rental_booking: {
          rental_location_listing_id: { _eq: $listingId }
          _or: [
            { status: { _in: [reserved, confirmed, active, awaiting_return] } }
            {
              _and: [
                { status: { _eq: proposed } }
                { contract_expires_at: { _gt: $now } }
              ]
            }
          ]
        }
      }
    ) {
      start_at
      end_at
      blocked_end_at
      rental_booking {
        id
        status
        units_booked
      }
    }
  }
`;

export const LIST_COMMITTED_RENTAL_BOOKING_WINDOWS_FOR_LISTING = `
  query ListCommittedRentalBookingWindowsForListing(
    $listingId: uuid!
    $now: timestamptz!
  ) {
    rental_booking_windows(
      where: {
        blocked_end_at: { _gt: $now }
        rental_booking: {
          rental_location_listing_id: { _eq: $listingId }
          _or: [
            { status: { _in: [reserved, confirmed, active, awaiting_return] } }
            {
              _and: [
                { status: { _eq: proposed } }
                { contract_expires_at: { _gt: $now } }
              ]
            }
          ]
        }
      }
    ) {
      start_at
      end_at
      blocked_end_at
      rental_booking {
        id
        status
        units_booked
      }
    }
  }
`;

export const INSERT_RENTAL_BOOKING = `
  mutation InsertRentalBooking($object: rental_bookings_insert_input!) {
    insert_rental_bookings_one(object: $object) {
      id
      booking_number
      status
      total_amount
      currency
      start_at
      end_at
    }
  }
`;

export const REACTIVATE_RENTAL_HOLD = `
  mutation ReactivateRentalHold(
    $bookingId: uuid!
    $amount: numeric!
    $currency: currency_enum!
    $attemptId: uuid!
  ) {
    update_rental_holds(
      where: {
        rental_booking_id: { _eq: $bookingId }
        status: { _eq: cancelled }
      }
      _set: {
        status: active
        client_hold_amount: $amount
        currency: $currency
        ledger_attempt_id: $attemptId
      }
    ) {
      affected_rows
    }
  }
`;

export const INSERT_RENTAL_HOLD = `
  mutation InsertRentalHold($object: rental_holds_insert_input!) {
    insert_rental_holds_one(object: $object) {
      id
      rental_booking_id
      client_hold_amount
      status
    }
  }
`;

export const GET_RENTAL_BOOKING_FULL = `
  query GetRentalBookingFull($id: uuid!) {
    rental_bookings_by_pk(id: $id) {
      id
      booking_number
      rental_request_id
      client_id
      business_id
      rental_location_listing_id
      start_at
      end_at
      total_amount
      currency
      status
      contract_expires_at
      units_booked
      security_deposit_amount
      authorized_amount
      captured_amount
      overtime_amount
      overtime_amount_override
      claimed_damage_amount
      inspection_policy_version
      reserved_cancel_after
      payment_timing
      payment_status
      card_pay_at_pickup
      reservation_fee_amount
      reservation_fee_status
      reservation_fee_ref
      reservation_fee_rail
      reservation_fee_settled_at
      actual_start_at
      return_due_at
      pickup_window_hours
      pickup_deadline_at
      return_buffer_hours
      actual_end_at
      renter_reported_returned_at
      pickup_inspection_pending
      end_reminder_sent_at
      rental_pricing_snapshot
      rental_start_pin_hash
      rental_start_pin_attempts
      rental_start_overwrite_code_hash
      rental_start_overwrite_code_used_at
      period_ended_notified_at
      commission_status
      commission_campaign_code
      commission_rate_bps
      commission_base_amount
      commission_amount
      merchant_payout_amount
      client { id user_id user { first_name } }
      business { id user_id name }
      rental_location_listing {
        business_location_id
        units_available
        base_price_per_hour
        base_price_per_day
        rental_item { name }
        business_location { address { country } }
      }
    }
  }
`;

/**
 * Viewer-safe booking detail for web app booking page.
 * Omits sensitive hashes. Authorization is enforced in Nest (not JWT Hasura role).
 */
export const GET_RENTAL_BOOKING_DETAIL_FOR_VIEWER = `
  query GetRentalBookingDetailForViewer($id: uuid!) {
    rental_bookings_by_pk(id: $id) {
      id
      booking_number
      status
      start_at
      end_at
      total_amount
      currency
      contract_expires_at
      security_deposit_amount
      authorized_amount
      captured_amount
      overtime_amount
      overtime_amount_override
      claimed_damage_amount
      reserved_cancel_after
      payment_timing
      payment_status
      card_pay_at_pickup
      reservation_fee_amount
      reservation_fee_status
      reservation_fee_rail
      reservation_fee_settled_at
      actual_start_at
      return_due_at
      pickup_window_hours
      pickup_deadline_at
      return_buffer_hours
      actual_end_at
      renter_reported_returned_at
      renter_return_escalated_at
      units_booked
      inspection_policy_version
      condition_declined_at
      refund_status
      refund_amount
      refund_currency
      refunded_at
      return_handed_back_at
      return_resolution
      rental_pricing_snapshot
      client_id
      business_id
      client {
        user {
          id
          first_name
          last_name
          phone_number
          email
        }
      }
      rental_location_listing {
        rental_item {
          id
          name
          rental_item_images(order_by: { display_order: asc }, limit: 1) {
            id
            display_url
            thumbnail
            thumbnail_status
            image_url
            alt_text
          }
        }
        business_location {
          name
          address { country }
        }
      }
      rental_hold {
        client_hold_amount
        status
      }
      rental_request {
        id
        rental_selection_windows
      }
    }
  }
`;

export const GET_RENTAL_BOOKING_FULL_BY_BOOKING_NUMBER = `
  query GetRentalBookingFullByBookingNumber($bookingNumber: String!) {
    rental_bookings(
      where: { booking_number: { _eq: $bookingNumber } }
      limit: 1
    ) {
      id
      booking_number
      rental_request_id
      client_id
      business_id
      rental_location_listing_id
      start_at
      end_at
      total_amount
      currency
      status
      contract_expires_at
      units_booked
      security_deposit_amount
      authorized_amount
      captured_amount
      overtime_amount
      payment_timing
      payment_status
      card_pay_at_pickup
      reservation_fee_amount
      reservation_fee_status
      reservation_fee_ref
      reservation_fee_rail
      reservation_fee_settled_at
      condition_declined_at
      actual_start_at
      return_due_at
      pickup_window_hours
      pickup_deadline_at
      return_buffer_hours
      actual_end_at
      rental_pricing_snapshot
      rental_start_pin_hash
      rental_start_pin_attempts
      rental_start_overwrite_code_hash
      rental_start_overwrite_code_used_at
      period_ended_notified_at
      commission_status
      commission_campaign_code
      commission_rate_bps
      commission_base_amount
      commission_amount
      merchant_payout_amount
      client { id user_id }
      business { id user_id name }
      rental_location_listing {
        business_location_id
        base_price_per_hour
        rental_item { name }
        business_location { address { country } }
      }
    }
  }
`;

export const UPDATE_RENTAL_BOOKING_STATUS = `
  mutation UpdateRentalBookingStatus(
    $id: uuid!
    $status: rental_booking_status_enum!
    $actualStart: timestamptz
    $actualEnd: timestamptz
    $pinHash: String
    $overwriteHash: String
    $overwriteUsedAt: timestamptz
    $notifiedAt: timestamptz
  ) {
    update_rental_bookings_by_pk(
      pk_columns: { id: $id }
      _set: {
        status: $status
        actual_start_at: $actualStart
        actual_end_at: $actualEnd
        rental_start_pin_hash: $pinHash
        rental_start_pin_attempts: 0
        rental_start_overwrite_code_hash: $overwriteHash
        rental_start_overwrite_code_used_at: $overwriteUsedAt
        period_ended_notified_at: $notifiedAt
      }
    ) {
      id
      status
    }
  }
`;

export const INCREMENT_RENTAL_PIN_ATTEMPTS = `
  mutation IncRentalPinAttempts($id: uuid!, $max: Int!) {
    update_rental_bookings(
      where: {
        id: { _eq: $id }
        rental_start_pin_attempts: { _lt: $max }
      }
      _inc: { rental_start_pin_attempts: 1 }
    ) {
      affected_rows
      returning { rental_start_pin_attempts }
    }
  }
`;

export const CAS_UPDATE_RENTAL_BOOKING = `
  mutation CasUpdateRentalBooking(
    $id: uuid!
    $from: [rental_booking_status_enum!]!
    $set: rental_bookings_set_input!
  ) {
    update_rental_bookings(
      where: { id: { _eq: $id }, status: { _in: $from } }
      _set: $set
    ) {
      affected_rows
    }
  }
`;

export const STAMP_RENTAL_ACTUAL_END_IF_ABSENT = `
  mutation StampRentalActualEndIfAbsent($id: uuid!, $at: timestamptz!) {
    update_rental_bookings(
      where: { id: { _eq: $id }, actual_end_at: { _is_null: true } }
      _set: { actual_end_at: $at }
    ) {
      affected_rows
      returning { actual_end_at }
    }
  }
`;

export const SET_RENTAL_PIN_IF_ABSENT = `
  mutation SetRentalPinIfAbsent($id: uuid!, $pinHash: String!) {
    update_rental_bookings(
      where: {
        id: { _eq: $id }
        status: { _eq: confirmed }
        rental_start_pin_hash: { _is_null: true }
      }
      _set: { rental_start_pin_hash: $pinHash, rental_start_pin_attempts: 0 }
    ) {
      affected_rows
    }
  }
`;

export const UPDATE_RENTAL_HOLD_STATUS = `
  mutation UpdateRentalHoldStatus(
    $bookingId: uuid!
    $from: rental_hold_status_enum!
    $status: rental_hold_status_enum!
  ) {
    update_rental_holds(
      where: {
        rental_booking_id: { _eq: $bookingId }
        status: { _eq: $from }
      }
      _set: { status: $status }
    ) {
      affected_rows
    }
  }
`;

export const INSERT_RENTAL_STATUS_HISTORY = `
  mutation InsertRentalStatusHistory($object: rental_status_history_insert_input!) {
    insert_rental_status_history_one(object: $object) {
      id
    }
  }
`;

export const CANCEL_CLIENT_RENTAL_REQUEST = `
  mutation CancelClientRentalRequest($requestId: uuid!, $clientId: uuid!) {
    cancel_client_rental_request(args: { p_request_id: $requestId, p_client_id: $clientId }) {
      id
      status
    }
  }
`;

export const CANCELLED_BOOKING_FOR_REQUEST = `
  query CancelledBookingForRequest($requestId: uuid!) {
    rental_bookings(
      where: {
        rental_request_id: { _eq: $requestId }
        status: { _eq: cancelled }
        payment_status: { _eq: cancelled }
      }
      limit: 1
    ) {
      id
    }
  }
`;

export const RESERVE_PROPOSED_RENTAL_BOOKING = `
  mutation ReserveProposedRentalBooking(
    $listingId: uuid!
    $requestId: uuid!
    $clientId: uuid!
    $businessId: uuid!
    $start: timestamptz!
    $end: timestamptz!
    $total: numeric!
    $currency: String!
    $snapshot: jsonb!
    $bookingNumber: String!
    $contractExpiresAt: timestamptz!
    $units: Int!
    $deposit: numeric!
    $windows: jsonb!
    $now: timestamptz!
    $policyVersion: Int
    $cardPayAtPickup: Boolean
    $reservationFeeAmount: numeric
    $reservationFeeRef: uuid
  ) {
    reserve_proposed_rental_booking(
      args: {
        p_listing_id: $listingId
        p_request_id: $requestId
        p_client_id: $clientId
        p_business_id: $businessId
        p_start: $start
        p_end: $end
        p_total: $total
        p_currency: $currency
        p_snapshot: $snapshot
        p_booking_number: $bookingNumber
        p_contract_expires_at: $contractExpiresAt
        p_units: $units
        p_deposit: $deposit
        p_windows: $windows
        p_now: $now
        p_policy_version: $policyVersion
        p_card_pay_at_pickup: $cardPayAtPickup
        p_reservation_fee_amount: $reservationFeeAmount
        p_reservation_fee_ref: $reservationFeeRef
      }
    ) {
      id
      booking_number
    }
  }
`;

export const ENQUEUE_RENTAL_SIDE_EFFECT = `
  mutation EnqueueRentalSideEffect($requestId: uuid!, $kind: String!, $payload: jsonb!, $error: String!) {
    enqueue_rental_side_effect(
      args: { p_request_id: $requestId, p_kind: $kind, p_payload: $payload, p_error: $error }
    ) {
      id
      attempts
    }
  }
`;

export const LIST_RENTAL_SIDE_EFFECTS = `
  query ListRentalSideEffects {
    rental_request_side_effects(where: { attempts: { _lt: 5 } }, order_by: { created_at: asc }, limit: 50) {
      id
      rental_request_id
      kind
      payload
      attempts
    }
  }
`;

export const DELETE_RENTAL_SIDE_EFFECT = `
  mutation DeleteRentalSideEffect($id: uuid!) {
    delete_rental_request_side_effects_by_pk(id: $id) { id }
  }
`;

export const RENTAL_TOTAL_OVERRIDE_MAX = `
  query RentalTotalOverrideMax($currency: String!, $country: String!) {
    application_configurations(
      where: {
        config_key: { _eq: "rentals_total_override_max" }
        status: { _eq: active }
        string_value: { _ilike: $currency }
        _or: [
          { country_code: { _eq: $country } }
          { country_code: { _is_null: true } }
        ]
      }
      order_by: [{ country_code: desc_nulls_last }, { version: desc }]
      limit: 5
    ) {
      number_value
      country_code
      string_value
    }
  }
`;

export const DASHBOARD_REQUESTS_EXPIRY_CONFIG = `
  query DashboardRequestsExpiryConfig {
    application_configurations(
      where: {
        config_key: {
          _in: [
            "rentals_dashboard_requests_autodecline_since"
            "rentals_dashboard_requests_autodecline_batch"
          ]
        }
        status: { _eq: active }
      }
    ) {
      config_key
      country_code
      string_value
      number_value
    }
  }
`;

export const LIST_HELD_WINDOWS_FOR_LISTINGS = `
  query ListHeldWindowsForListings($listingIds: [uuid!]!, $now: timestamptz!) {
    rental_booking_windows(
      where: {
        rental_booking: {
          rental_location_listing_id: { _in: $listingIds }
          _or: [
            { status: { _in: [reserved, confirmed, active, awaiting_return] } }
            { _and: [{ status: { _eq: proposed } }, { contract_expires_at: { _gt: $now } }] }
          ]
        }
      }
    ) {
      start_at
      end_at
      blocked_end_at
      rental_booking { id status rental_location_listing_id units_booked }
    }
  }
`;

export const CANCEL_RENTAL_REQUEST = `
  mutation CancelRentalRequest($id: uuid!, $status: rental_request_status_enum!) {
    update_rental_requests(
      where: { id: { _eq: $id }, status: { _eq: $status } }
      _set: { status: cancelled }
    ) {
      affected_rows
    }
  }
`;

export const UPDATE_RENTAL_REQUEST_STATUS = `
  mutation UpdateRentalRequestStatus($id: uuid!, $status: rental_request_status_enum!) {
    update_rental_requests_by_pk(pk_columns: { id: $id }, _set: { status: $status }) {
      id
      status
    }
  }
`;

export const LIST_ACTIVE_BOOKINGS_ENDING_SOON = `
  query ListActiveBookingsEndingSoon($now: timestamptz!, $until: timestamptz!) {
    rental_bookings(
      where: {
        status: { _eq: active }
        end_reminder_sent_at: { _is_null: true }
        _or: [
          { end_at: { _gt: $now, _lte: $until } }
          { return_due_at: { _gt: $now, _lte: $until } }
        ]
      }
    ) {
      id
      end_at
      return_due_at
    }
  }
`;

export const LIST_ACTIVE_BOOKINGS_PAST_END = `
  query ListActiveBookingsPastEnd($now: timestamptz!) {
    rental_bookings(
      where: {
        status: { _eq: active }
        _or: [{ end_at: { _lte: $now } }, { return_due_at: { _lte: $now } }]
        period_ended_notified_at: { _is_null: true }
      }
    ) {
      id
      end_at
      return_due_at
      period_ended_notified_at
    }
  }
`;

export const GET_BUSINESS_RENTAL_ITEMS = `
  query GetBusinessRentalItems($businessId: uuid!) {
    rental_items(
      where: { business_id: { _eq: $businessId }, deleted_at: { _is_null: true } }
      order_by: { updated_at: desc }
    ) {
      id
      name
      description
      currency
      rental_category_id
      is_active
      deleted_at
      operation_mode
      take_home_acknowledged
      rental_item_images(order_by: { display_order: asc }) {
        id
        display_url
        thumbnail
        thumbnail_status
        image_url
        display_order
      }
      rental_location_listings {
        id
        business_location_id
        base_price_per_hour
        base_price_per_day
        offers_hourly
        offers_daily
        security_deposit_amount
        reservation_fee_enabled
        is_active
        deleted_at
        moderation_status
        moderated_at
      }
    }
  }
`;

export const GET_BUSINESS_RENTAL_ITEM_DETAIL = `
  query GetBusinessRentalItemDetail($id: uuid!) {
    rental_items_by_pk(id: $id) {
      id
      name
      description
      rental_category_id
      currency
      tags
      is_active
      deleted_at
      operation_mode
      take_home_acknowledged
      rental_item_images(order_by: { display_order: asc }) {
        id
        display_url
        thumbnail
        thumbnail_status
        image_url
        display_order
      }
      rental_location_listings(order_by: { created_at: desc }) {
        id
        business_location_id
        base_price_per_hour
        base_price_per_day
        offers_hourly
        offers_daily
        security_deposit_amount
        reservation_fee_enabled
        min_rental_hours
        max_rental_hours
        units_available
        pickup_window_hours
        return_buffer_hours
        is_active
        deleted_at
        moderation_status
        moderated_at
        moderated_by_user_id
        moderation_source
        ai_reviewed_at
        pickup_instructions
        dropoff_instructions
        weekly_availability(order_by: { weekday: asc }) {
          id
          weekday
          is_available
          start_time
          end_time
        }
        business_location {
          id
          name
        }
        ai_reviews(order_by: { created_at: desc }, limit: 1) {
          id
          status
          decision_reason
          proposed_title
          proposed_description
          rejection_fields
          completed_at
        }
      }
    }
  }
`;

export const UPDATE_BUSINESS_RENTAL_ITEM = `
  mutation UpdateBusinessRentalItem($id: uuid!, $_set: rental_items_set_input!) {
    update_rental_items_by_pk(pk_columns: { id: $id }, _set: $_set) {
      id
    }
  }
`;

export const UPDATE_BUSINESS_RENTAL_LISTING = `
  mutation UpdateBusinessRentalListing(
    $id: uuid!
    $_set: rental_location_listings_set_input!
  ) {
    update_rental_location_listings_by_pk(pk_columns: { id: $id }, _set: $_set) {
      id
    }
  }
`;

export const GET_RENTAL_LISTING_BUSINESS_CHECK = `
  query RentalListingBusinessCheck($id: uuid!) {
    rental_location_listings_by_pk(id: $id) {
      id
      deleted_at
      moderation_status
      rental_item {
        id
        business_id
        deleted_at
        operation_mode
        take_home_acknowledged
      }
      business_location {
        address { country }
      }
    }
  }
`;

export const RESET_RENTAL_LISTING_MODERATION_PENDING = `
  mutation ResetRentalListingModerationPending($id: uuid!) {
    update_rental_location_listings_by_pk(
      pk_columns: { id: $id }
      _set: {
        moderation_status: pending
        moderated_at: null
        moderated_by_user_id: null
      }
    ) {
      id
    }
  }
`;

export const PUBLISH_RENTAL_LISTING_FROM_DRAFT = `
  mutation PublishRentalListingFromDraft($id: uuid!) {
    update_rental_location_listings(
      where: {
        id: { _eq: $id }
        moderation_status: { _eq: draft }
        deleted_at: { _is_null: true }
      }
      _set: {
        moderation_status: pending
        moderated_at: null
        moderated_by_user_id: null
        moderation_source: null
      }
    ) {
      affected_rows
      returning {
        id
        moderation_status
      }
    }
  }
`;

export const GET_RENTAL_LISTING_MODES = `
  query GetRentalListingModes($id: uuid!) {
    rental_location_listings_by_pk(id: $id) {
      offers_hourly
      offers_daily
      base_price_per_hour
      base_price_per_day
    }
  }
`;

export const GET_RENTAL_LISTING_MIN_MAX = `
  query GetRentalListingMinMax($id: uuid!) {
    rental_location_listings_by_pk(id: $id) {
      min_rental_hours
      max_rental_hours
    }
  }
`;

export const GET_CLIENT_RENTAL_REQUESTS = `
  query GetClientRentalRequests($clientId: uuid!) {
    rental_requests(
      where: { client_id: { _eq: $clientId } }
      order_by: { created_at: desc }
      limit: 30
    ) {
      id
      status
      rental_selection_windows
      created_at
      business_response_note
      client_request_note
      units_requested
      inspection_policy_version
      edit_version
      quoted_total
      price_change_seen_at
      change_summary
      unavailable_reason_code
      rental_pricing_snapshot
      responded_at
      expires_at
      rental_location_listing {
        id
        base_price_per_hour
        base_price_per_day
        security_deposit_amount
        reservation_fee_enabled
        business_location {
          name
          address { city country }
        }
        rental_item {
          name
          currency
          business { name }
          rental_category { name }
          rental_item_images(order_by: { display_order: asc }, limit: 1) {
            id
            image_url
            display_url
            thumbnail
            alt_text
          }
        }
      }
      rental_booking {
        id
        status
        end_at
        return_due_at
        pickup_window_hours
        pickup_deadline_at
        return_buffer_hours
        contract_expires_at
        payment_timing
        payment_status
        card_pay_at_pickup
        reservation_fee_amount
        reservation_fee_status
        renter_reported_returned_at
        renter_return_escalated_at
      }
    }
  }
`;

export const GET_CLIENT_RENTAL_BOOKINGS = `
  query GetClientRentalBookings($clientId: uuid!) {
    rental_bookings(
      where: { client_id: { _eq: $clientId } }
      order_by: { created_at: desc }
      limit: 50
    ) {
      id
      booking_number
      status
      start_at
      end_at
      return_due_at
      pickup_window_hours
      pickup_deadline_at
      return_buffer_hours
      total_amount
      currency
      units_booked
      contract_expires_at
      security_deposit_amount
      overtime_amount
      payment_timing
      payment_status
      card_pay_at_pickup
      reservation_fee_amount
      reservation_fee_status
      renter_reported_returned_at
      renter_return_escalated_at
      created_at
      updated_at
      rental_request_id
      rental_pricing_snapshot
      rental_location_listing {
        id
        business_location {
          name
        }
        rental_item {
          name
          currency
          rental_item_images(order_by: { display_order: asc }, limit: 1) {
            id
            display_url
            thumbnail
            thumbnail_status
            image_url
          }
        }
      }
    }
  }
`;

export const DASHBOARD_REQUESTS_FLAG = `
  query DashboardRequestsFlag {
    application_configurations(
      where: {
        config_key: { _eq: "rentals_dashboard_requests_enabled" }
        status: { _eq: "active" }
      }
    ) {
      boolean_value
      country_code
    }
  }
`;

export const LIST_RECENT_NO_RESPONSE_REQUESTS = `
  query ListRecentNoResponseRequests($where: rental_requests_bool_exp!) {
    rental_requests(where: $where, order_by: { responded_at: desc }, limit: 5) {
      id
      created_at
      requested_start_at
      responded_at
      rental_selection_windows
      client { user { first_name last_name } }
      rental_location_listing {
        rental_item { name }
        business_location { address { country } }
      }
    }
  }
`;

export const EXPIRE_RENTAL_REQUEST_NO_RESPONSE = `
  mutation ExpireRentalRequestNoResponse($id: uuid!, $respondedAt: timestamptz!) {
    update_rental_requests(
      where: { id: { _eq: $id }, status: { _eq: pending } }
      _set: {
        status: unavailable
        unavailable_reason_code: "no_response"
        responded_at: $respondedAt
        business_response_note: null
      }
    ) {
      affected_rows
    }
  }
`;

export const DISMISS_RENTAL_REQUEST_EXPIRY_NOTICE = `
  mutation DismissRentalRequestExpiryNotice($where: rental_requests_bool_exp!, $dismissedAt: timestamptz!) {
    update_rental_requests(where: $where, _set: { expiry_notice_dismissed_at: $dismissedAt }) {
      affected_rows
    }
  }
`;

export const LIST_PENDING_RENTAL_REQUESTS_FOR_EXPIRY = `
  query ListPendingRentalRequestsForExpiry($where: rental_requests_bool_exp!, $limit: Int!, $offset: Int!) {
    rental_requests(
      where: $where
      order_by: { respond_by: asc }
      limit: $limit
      offset: $offset
    ) {
      id
      created_at
      requested_start_at
      respond_by
      rental_selection_windows
      client { user_id user { first_name last_name } }
      rental_location_listing {
        id
        business_location { address { country } }
        rental_item { name business { name user_id } }
      }
    }
  }
`;

export const BOOKING_IDS_FOR_RENTAL_REQUEST = `
  query BookingIdsForRentalRequest($requestId: uuid!) {
    rental_bookings(where: { rental_request_id: { _eq: $requestId } }, limit: 5) {
      id
    }
  }
`;

export const GET_BUSINESS_RENTAL_REQUESTS = `
  query GetBusinessRentalRequests(
    $where: rental_requests_bool_exp!
    $limit: Int!
    $offset: Int!
    $orderBy: [rental_requests_order_by!]
  ) {
    rental_requests(
      where: $where
      order_by: $orderBy
      limit: $limit
      offset: $offset
    ) {
      id
      created_at
      requested_start_at
      requested_end_at
      respond_by
      status
      rental_selection_windows
      rental_pricing_snapshot
      business_response_note
      client_request_note
      units_requested
      inspection_policy_version
      edit_version
      quoted_total
      change_summary
      unavailable_reason_code
      expires_at
      responded_at
      client {
        id
        user {
          first_name
          last_name
          email
          phone_number
        }
      }
      rental_booking {
        id
        status
        booking_number
        end_at
        actual_start_at
        return_due_at
        pickup_window_hours
        pickup_deadline_at
        return_buffer_hours
        payment_timing
        payment_status
        total_amount
        overtime_amount
        inspection_policy_version
        renter_reported_returned_at
        renter_return_escalated_at
      }
      rental_location_listing {
        id
        units_available
        base_price_per_hour
        base_price_per_day
        security_deposit_amount
        reservation_fee_enabled
        business_location {
          name
          address {
            city
            country
          }
        }
        weekly_availability(order_by: { weekday: asc }) {
          weekday
          is_available
          start_time
          end_time
        }
        rental_item {
          name
          currency
          business {
            name
          }
          rental_item_images(order_by: { display_order: asc }, limit: 1) {
            id
            display_url
            thumbnail
            thumbnail_status
            image_url
            alt_text
          }
        }
      }
    }
    rental_requests_aggregate(where: $where) {
      aggregate {
        count
      }
    }
  }
`;

export const GET_BUSINESS_RENTAL_SCHEDULE = `
  query GetBusinessRentalSchedule($businessId: uuid!, $rentalItemId: uuid!) {
    rental_bookings(
      where: {
        status: { _in: [proposed, reserved, confirmed, active, awaiting_return] }
        rental_location_listing: {
          rental_item: { business_id: { _eq: $businessId } }
          rental_item_id: { _eq: $rentalItemId }
        }
      }
      order_by: { start_at: asc }
      limit: 500
    ) {
      id
      status
      start_at
      end_at
      actual_start_at
      return_due_at
      pickup_window_hours
      pickup_deadline_at
      return_buffer_hours
      renter_reported_returned_at
      total_amount
      currency
      rental_location_listing {
        id
        business_location {
          id
          name
          address {
            country
          }
        }
        rental_item {
          id
          name
        }
      }
      rental_request {
        id
        created_at
        client {
          id
          user {
            first_name
            last_name
            phone_number
            email
          }
        }
      }
    }
  }
`;

export const LIST_EXPIRED_PROPOSED_RENTAL_BOOKINGS = `
  query ListExpiredProposedRentalBookings($now: timestamptz!) {
    rental_bookings(
      where: {
        status: { _eq: proposed }
        contract_expires_at: { _lte: $now }
      }
    ) {
      id
      rental_request_id
    }
  }
`;

export const LIST_EXPIRED_RESERVED_RENTAL_BOOKINGS = `
  query ListExpiredReservedRentalBookings($now: timestamptz!) {
    rental_bookings(
      where: {
        status: { _eq: reserved }
        actual_start_at: { _is_null: true }
        start_at: { _lte: $now }
      }
    ) {
      id
    }
  }
`;

/** Used only when the inspection columns are not migrated yet. */
export const LIST_EXPIRED_RESERVED_RENTAL_BOOKINGS_LEGACY = `
  query ListExpiredReservedRentalBookingsLegacy($now: timestamptz!) {
    rental_bookings(
      where: {
        status: { _eq: reserved }
        start_at: { _lte: $now }
        actual_start_at: { _is_null: true }
      }
    ) {
      id
    }
  }
`;

export const LIST_RENTAL_NO_SHOWS = `
  query ListRentalNoShows($now: timestamptz!) {
    rental_bookings(
      where: {
        status: { _eq: confirmed }
        actual_start_at: { _is_null: true }
        _or: [{ end_at: { _lte: $now } }, { pickup_deadline_at: { _lte: $now } }]
      }
    ) {
      id
    }
  }
`;

export const LIST_RENTAL_START_DAY_CANDIDATES = `
  query ListRentalStartDayCandidates($from: timestamptz!, $until: timestamptz!) {
    rental_bookings(
      where: {
        status: { _eq: confirmed }
        actual_start_at: { _is_null: true }
        start_at: { _gte: $from, _lte: $until }
      }
    ) {
      id
    }
  }
`;

export const INSERT_BUSINESS_RENTAL_ITEM = `
  mutation InsertBusinessRentalItem($object: rental_items_insert_input!) {
    insert_rental_items_one(object: $object) {
      id
    }
  }
`;

export const INSERT_BUSINESS_RENTAL_LISTING = `
  mutation InsertBusinessRentalListing($object: rental_location_listings_insert_input!) {
    insert_rental_location_listings_one(object: $object) {
      id
    }
  }
`;

export const UPSERT_RENTAL_LISTING_WEEKLY_AVAILABILITY = `
  mutation UpsertRentalListingWeeklyAvailability($objects: [rental_listing_weekly_availability_insert_input!]!) {
    insert_rental_listing_weekly_availability(
      objects: $objects
      on_conflict: {
        constraint: rental_listing_weekly_availability_unique
        update_columns: [is_available, start_time, end_time, updated_at]
      }
    ) {
      affected_rows
    }
  }
`;

export const GET_RENTAL_ITEM_BUSINESS_CHECK = `
  query RentalItemBusinessCheck($id: uuid!) {
    rental_items_by_pk(id: $id) {
      id
      business_id
      currency
      deleted_at
    }
  }
`;

export const COUNT_IN_FLIGHT_RENTAL_BOOKINGS_FOR_LISTING = `
  query CountInFlightBookingsForListing($listingId: uuid!) {
    rental_bookings_aggregate(
      where: {
        rental_location_listing_id: { _eq: $listingId }
        status: { _in: [proposed, reserved, confirmed, active, awaiting_return] }
      }
    ) {
      aggregate {
        count
      }
    }
  }
`;

export const COUNT_OPEN_RENTAL_REQUESTS_FOR_LISTING = `
  query CountOpenRentalRequestsForListing($listingId: uuid!) {
    rental_requests_aggregate(
      where: {
        rental_location_listing_id: { _eq: $listingId }
        status: { _in: [pending, available] }
      }
    ) {
      aggregate {
        count
      }
    }
  }
`;

export const COUNT_IN_FLIGHT_RENTAL_BOOKINGS_FOR_RENTAL_ITEM = `
  query CountInFlightBookingsForRentalItem($rentalItemId: uuid!) {
    rental_bookings_aggregate(
      where: {
        rental_location_listing: { rental_item_id: { _eq: $rentalItemId } }
        status: { _in: [proposed, reserved, confirmed, active, awaiting_return] }
      }
    ) {
      aggregate {
        count
      }
    }
  }
`;

export const COUNT_OPEN_RENTAL_REQUESTS_FOR_RENTAL_ITEM = `
  query CountOpenRentalRequestsForRentalItem($rentalItemId: uuid!) {
    rental_requests_aggregate(
      where: {
        rental_location_listing: { rental_item_id: { _eq: $rentalItemId } }
        status: { _in: [pending, available] }
      }
    ) {
      aggregate {
        count
      }
    }
  }
`;

export const SOFT_DELETE_RENTAL_LOCATION_LISTING = `
  mutation SoftDeleteRentalLocationListing($id: uuid!, $deletedAt: timestamptz!) {
    update_rental_location_listings_by_pk(
      pk_columns: { id: $id }
      _set: { deleted_at: $deletedAt, is_active: false }
    ) {
      id
    }
  }
`;

export const SOFT_DELETE_RENTAL_LISTINGS_FOR_ITEM = `
  mutation SoftDeleteRentalListingsForItem($rentalItemId: uuid!, $deletedAt: timestamptz!) {
    update_rental_location_listings(
      where: {
        rental_item_id: { _eq: $rentalItemId }
        deleted_at: { _is_null: true }
      }
      _set: { deleted_at: $deletedAt, is_active: false }
    ) {
      affected_rows
    }
  }
`;

export const SOFT_DELETE_RENTAL_ITEM = `
  mutation SoftDeleteRentalItem($id: uuid!, $deletedAt: timestamptz!) {
    update_rental_items_by_pk(
      pk_columns: { id: $id }
      _set: { deleted_at: $deletedAt, is_active: false }
    ) {
      id
    }
  }
`;

export const GET_BUSINESS_LOCATION_OWNER = `
  query BusinessLocationOwner($id: uuid!) {
    business_locations_by_pk(id: $id) {
      id
      business_id
      address { country }
    }
  }
`;

export const GET_BUSINESS_RENTAL_ITEM_ACTIVITY_STATS = `
  query GetBusinessRentalItemActivityStats(
    $businessId: uuid!
    $rentalItemId: uuid!
  ) {
    rental_items_by_pk(id: $rentalItemId) {
      id
      name
      currency
    }
    completed: rental_bookings_aggregate(
      where: {
        status: { _eq: completed }
        rental_location_listing: {
          rental_item_id: { _eq: $rentalItemId }
          rental_item: { business_id: { _eq: $businessId } }
        }
      }
    ) {
      aggregate {
        count
        sum {
          total_amount
          overtime_amount
        }
      }
    }
    currentlyOut: rental_bookings_aggregate(
      where: {
        status: { _in: [active, awaiting_return] }
        rental_location_listing: {
          rental_item_id: { _eq: $rentalItemId }
          rental_item: { business_id: { _eq: $businessId } }
        }
      }
    ) {
      aggregate {
        count
      }
    }
    upcoming: rental_bookings_aggregate(
      where: {
        status: { _in: [proposed, reserved, confirmed, active, awaiting_return] }
        rental_location_listing: {
          rental_item_id: { _eq: $rentalItemId }
          rental_item: { business_id: { _eq: $businessId } }
        }
      }
    ) {
      aggregate {
        count
      }
    }
    openRequests: rental_requests_aggregate(
      where: {
        status: { _eq: pending }
        rental_location_listing: {
          rental_item_id: { _eq: $rentalItemId }
          rental_item: { business_id: { _eq: $businessId } }
        }
      }
    ) {
      aggregate {
        count
      }
    }
    lastCompleted: rental_bookings(
      where: {
        status: { _eq: completed }
        rental_location_listing: {
          rental_item_id: { _eq: $rentalItemId }
          rental_item: { business_id: { _eq: $businessId } }
        }
      }
      order_by: [{ actual_end_at: desc_nulls_last }, { end_at: desc }]
      limit: 1
    ) {
      actual_end_at
      end_at
    }
    nextStart: rental_bookings(
      where: {
        status: { _in: [proposed, reserved, confirmed, active, awaiting_return] }
        rental_location_listing: {
          rental_item_id: { _eq: $rentalItemId }
          rental_item: { business_id: { _eq: $businessId } }
        }
      }
      order_by: { start_at: asc }
      limit: 1
    ) {
      start_at
    }
  }
`;

export const GET_BUSINESS_RENTAL_ITEM_ACTIVITY_BOOKINGS = `
  query GetBusinessRentalItemActivityBookings(
    $where: rental_bookings_bool_exp!
    $limit: Int!
    $offset: Int!
    $orderBy: [rental_bookings_order_by!]!
  ) {
    rental_bookings(
      where: $where
      limit: $limit
      offset: $offset
      order_by: $orderBy
    ) {
      id
      status
      start_at
      end_at
      actual_start_at
      return_due_at
      actual_end_at
      total_amount
      overtime_amount
      currency
      settlement_completed_at
      rental_location_listing {
        id
        business_location {
          id
          name
        }
        rental_item {
          id
          name
        }
      }
      rental_request {
        id
        created_at
        client {
          id
          user {
            first_name
            last_name
            phone_number
            email
          }
        }
      }
    }
    rental_bookings_aggregate(where: $where) {
      aggregate {
        count
      }
    }
  }
`;
