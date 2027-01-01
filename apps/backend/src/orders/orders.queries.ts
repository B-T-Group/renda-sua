import { gql } from 'graphql-request';

// Query for listing orders with filters
export const GET_ORDERS = gql`
  query GetBusinessOrders($filters: orders_bool_exp, $limit: Int) {
    orders(
      where: $filters
      order_by: [{ created_at: desc }, { id: desc }]
      limit: $limit
    ) {
      id
      order_number
      client_id
      business_id
      business_location_id
      assigned_agent_id
      delivery_address_id
      subtotal
      base_delivery_fee
      per_km_delivery_fee
      tax_amount
      service_fee
      pricing_version
      merchant_items_subtotal
      item_tax_amount
      commission_tax_amount
      service_fee_tax_amount
      client_charged_total
      stripe_receipt_url
      items_tax_exempt
      business_net_total
      tax_breakdown
      tax_jurisdiction
      total_amount
      currency
      current_status
      delivery_overdue_at
      estimated_delivery_time
      actual_delivery_time
      special_instructions
      preferred_delivery_time
      requires_fast_delivery
      payment_method
      payment_status
      payment_source
      cash_collected_at
      cash_collected_by_user_id
      merchant_cash_paid_at
      merchant_cash_paid_by_user_id
      merchant_cash_received_at
      merchant_cash_received_by_user_id
      merchant_cash_amount
      payment_timing
      reconciliation_status
      fulfillment_method
      fulfillment_timing
      promised_ready_at
      promised_fulfill_by
      pickup_by
      pickup_due_at
      estimated_prep_minutes
      is_cooked_food_pickup
      eat_in
      eat_in_unavailable
      table_label
      client_arrived_at
      pay_after_merchant_confirm
      pay_after_agent_assigned
      payment_requested_at
      shipping_tracking_number
      shipping_carrier
      shipped_at
      received_at
      recipient_name
      recipient_phone
      recipient_notify_whatsapp
      is_third_party_recipient
      payer_name
      payer_country
      payer_payment_rail
      fulfillment_country
      is_diaspora_order
      presentment_currency
      presentment_amount
      created_at
      updated_at
      client {
        id
        user {
          id
          first_name
          last_name
          email
          phone_number
        }
      }
      business_location {
        id
        name
        location_type
        mobile_payment_phone {
          is_verified
        }
        address {
          id
          address_line_1
          address_line_2
          city
          state
          postal_code
          country
          instructions
        }
      }
      delivery_address {
        id
        address_line_1
        address_line_2
        city
        state
        postal_code
        country
        instructions
      }
      assigned_agent {
        id
        user {
          id
          first_name
          last_name
          email
          profile_picture_url
        }
      }
      order_items {
        id
        item_name
        item_description
        unit_price
        quantity
        total_price
        special_instructions
        item_variant_id
        variant_name
        variant_snapshot
        is_cooked_food
        item {
          sku
          currency
          preparation_minutes
          model
          color
          weight
          weight_unit
          dimensions
          is_cooked_food
          brand {
            id
            name
          }
          item_sub_category {
            id
            name
            item_category {
              id
              name
            }
          }
          item_images(order_by: { display_order: asc }) {
            id
            image_url
            image_type
            display_order
            thumbnail
            thumbnail_status
            display_url
          }
        }
      }
      order_status_history {
        changed_by_type
        changed_by_user {
          agent {
            user {
              email
              first_name
              last_name
            }
          }
          business {
            user {
              email
              first_name
              last_name
            }
          }
          client {
            user {
              first_name
              email
              last_name
            }
          }
        }
        changed_by_user_id
        created_at
        id
        previous_status
        status
        notes
      }
      delivery_time_windows {
        id
        slot_id
        preferred_date
        time_slot_start
        time_slot_end
        is_confirmed
        special_instructions
        confirmed_at
        confirmed_by
        slot {
          id
          slot_name
          slot_type
          start_time
          end_time
        }
      }
      delivery_time_window_id
    }
  }
`;

// Query for fetching single order by ID
export const GET_ORDER_BY_ID = gql`
  query GetOrderById($orderId: uuid!) {
    orders_by_pk(id: $orderId) {
      id
      order_number
      client_id
      business_id
      business_location_id
      assigned_agent_id
      delivery_address_id
      subtotal
      base_delivery_fee
      tax_amount
      service_fee
      pricing_version
      merchant_items_subtotal
      item_tax_amount
      commission_tax_amount
      service_fee_tax_amount
      client_charged_total
      stripe_receipt_url
      items_tax_exempt
      business_net_total
      total_amount
      per_km_delivery_fee
      currency
      current_status
      estimated_delivery_time
      actual_delivery_time
      special_instructions
      preferred_delivery_time
      payment_method
      payment_status
      verified_agent_delivery
      deposit_amount
      deposit_minimum_applied
      deposit_mobile_payment_transaction_id
      deposit_status
      deposit_refund_status
      deposit_forfeit_reason
      deposit_forfeited_at
      deposit_forfeited_by_user_id
      deposit_refunded_at
      fulfillment_method
      fulfillment_timing
      promised_ready_at
      promised_fulfill_by
      estimated_prep_minutes
      is_cooked_food_pickup
      eat_in
      eat_in_unavailable
      table_label
      client_arrived_at
      pay_after_merchant_confirm
      pay_after_agent_assigned
      payment_requested_at
      shipping_tracking_number
      shipping_carrier
      shipped_at
      received_at
      recipient_name
      recipient_phone
      recipient_notify_whatsapp
      is_third_party_recipient
      payer_name
      payer_country
      payer_payment_rail
      fulfillment_country
      is_diaspora_order
      presentment_currency
      presentment_amount
      created_at
      updated_at
      client {
        id
        user_id
        user {
          id
          first_name
          last_name
          email
          phone_number
        }
      }
      business {
        id
        user_id
        name
        user {
          id
          first_name
          last_name
          email
          phone_number
        }
      }
      business_location {
        id
        name
        location_type
        mobile_payment_phone {
          is_verified
        }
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
          instructions
        }
      }
      delivery_address {
        id
        address_line_1
        address_line_2
        city
        state
        postal_code
        country
        latitude
        longitude
        instructions
      }
      assigned_agent {
        id
        user_id
        is_verified
        is_internal
        user {
          id
          first_name
          last_name
          email
          phone_number
          profile_picture_url
        }
      }
      order_items {
        id
        business_inventory_id
        item_id
        item_variant_id
        variant_name
        variant_snapshot
        item_name
        item_description
        unit_price
        quantity
        total_price
        special_instructions
        is_cooked_food
        item {
          id
          sku
          name
          description
          currency
          preparation_minutes
          model
          color
          weight
          weight_unit
          dimensions
          is_cooked_food
          brand {
            id
            name
            description
          }
          item_sub_category {
            id
            name
            description
            item_category {
              id
              name
              description
            }
          }
          item_images(order_by: { display_order: asc }) {
            id
            image_url
            alt_text
            display_order
          }
        }
      }
      order_status_history {
        id
        order_id
        status
        previous_status
        notes
        changed_by_type
        changed_by_user_id
        created_at
        changed_by_user {
          id
          first_name
          last_name
          email
          agent {
            id
            user {
              first_name
              last_name
              email
            }
          }
          business {
            id
            name
            user {
              first_name
              last_name
              email
            }
          }
          client {
            id
            user {
              first_name
              last_name
              email
            }
          }
        }
      }
      order_holds {
        id
        client_id
        agent_id
        client_hold_amount
        agent_hold_amount
        delivery_fees
        currency
        status
        item_settlement_completed_at
        delivery_settlement_completed_at
        created_at
        updated_at
      }
      delivery_time_windows {
        id
        order_id
        slot_id
        preferred_date
        time_slot_start
        time_slot_end
        is_confirmed
        special_instructions
        confirmed_at
        confirmed_by
        created_at
        updated_at
        slot {
          id
          slot_name
          slot_type
          start_time
          end_time
          is_active
        }
        confirmedByUser {
          id
          first_name
          last_name
          email
        }
      }
    }
  }
`;

// Query for fetching order by order number
export const GET_ORDER_BY_NUMBER = gql`
  query GetOrderByNumber($orderNumber: String!) {
    orders(where: { order_number: { _eq: $orderNumber } }, limit: 1) {
      id
      order_number
      current_status
      subtotal
      base_delivery_fee
      per_km_delivery_fee
      tax_amount
      service_fee
      pricing_version
      merchant_items_subtotal
      item_tax_amount
      commission_tax_amount
      service_fee_tax_amount
      client_charged_total
      stripe_receipt_url
      items_tax_exempt
      business_net_total
      total_amount
      currency
      estimated_delivery_time
      special_instructions
      business_id
      client_id
      delivery_address_id
      fulfillment_method
      requires_fast_delivery
      client {
        user_id
        user {
          id
          first_name
          last_name
          email
        }
      }
      business_location {
        id
        address_id
        business {
          id
          name
          is_verified
          user {
            id
            email
          }
        }
        address {
          id
          address_line_1
          address_line_2
          city
          state
          postal_code
          country
          instructions
        }
      }
      delivery_address {
        id
        address_line_1
        address_line_2
        city
        state
        postal_code
        country
        instructions
      }
      order_items {
        id
        item_name
        item_description
        unit_price
        quantity
        total_price
        special_instructions
        item {
          id
          sku
          name
          description
          currency
          preparation_minutes
          model
          color
          weight
          weight_unit
          dimensions
          brand {
            id
            name
          }
          item_sub_category {
            id
            name
            item_category {
              id
              name
            }
          }
          item_images(order_by: { display_order: asc }) {
            id
            image_url
          }
        }
      }
      delivery_time_windows {
        id
        order_id
        slot_id
        preferred_date
        time_slot_start
        time_slot_end
        is_confirmed
        special_instructions
        confirmed_at
        confirmed_by
        created_at
        updated_at
        slot {
          id
          slot_name
          slot_type
          start_time
          end_time
          is_active
        }
        confirmedByUser {
          id
          first_name
          last_name
          email
        }
      }
    }
  }
`;

// Query for basic order details
export const GET_ORDER_DETAILS = gql`
  query GetOrder($orderId: uuid!) {
    orders_by_pk(id: $orderId) {
      id
      order_number
      current_status
      total_amount
      currency
      business_id
      client_id
      delivery_address_id
      client {
        user_id
      }
      business {
        user_id
      }
      business_location {
        address_id
      }
      assigned_agent_id
      assigned_agent {
        user_id
      }
    }
  }
`;

// Query for order with item details
export const GET_ORDER_WITH_ITEMS = gql`
  query GetOrderWithItems($orderId: uuid!) {
    orders_by_pk(id: $orderId) {
      id
      order_number
      current_status
      subtotal
      base_delivery_fee
      tax_amount
      service_fee
      pricing_version
      merchant_items_subtotal
      item_tax_amount
      commission_tax_amount
      service_fee_tax_amount
      client_charged_total
      stripe_receipt_url
      items_tax_exempt
      business_net_total
      total_amount
      currency
      business_id
      client_id
      delivery_address_id
      client {
        user_id
        user {
          id
          first_name
          last_name
          email
        }
      }
      business_location {
        id
        address_id
        business {
          id
          name
          user {
            id
            email
          }
        }
        address {
          id
          address_line_1
          address_line_2
          city
          state
          postal_code
          country
          instructions
        }
      }
      delivery_address {
        id
        address_line_1
        address_line_2
        city
        state
        postal_code
        country
        instructions
      }
      order_items {
        id
        item_name
        item_description
        unit_price
        quantity
        total_price
        special_instructions
        item {
          id
          sku
          name
          description
          currency
          preparation_minutes
          model
          color
          weight
          weight_unit
          dimensions
          brand {
            id
            name
          }
          item_sub_category {
            id
            name
            item_category {
              id
              name
            }
          }
          item_images(order_by: { display_order: asc }) {
            id
            image_url
          }
        }
      }
    }
  }
`;

// Query for open orders (for agents)
export const GET_OPEN_ORDERS = gql`
  query OpenOrders {
    orders(
      where: {
        current_status: { _eq: "ready_for_pickup" }
        assigned_agent_id: { _is_null: true }
      }
    ) {
      id
      order_number
      recipient_name
      recipient_phone
      is_third_party_recipient
      is_diaspora_order
      fulfillment_country
      business {
        name
      }
      client {
        user {
          id
          first_name
          last_name
          phone_number
          email
        }
      }
      business_location {
        id
        name
        address {
          address_line_1
          city
          state
          country
          postal_code
          instructions
        }
      }
      delivery_address {
        id
        address_line_1
        address_line_2
        city
        state
        postal_code
        country
        instructions
      }
      order_items {
        id
        item_name
        item_description
        unit_price
        quantity
        total_price
        special_instructions
        item {
          sku
          currency
          preparation_minutes
          model
          color
          weight
          weight_unit
          dimensions
          brand {
            id
            name
          }
          item_sub_category {
            id
            name
            item_category {
              id
              name
            }
          }
          item_images(order_by: { display_order: asc }) {
            id
            image_url
          }
        }
      }
      subtotal
      base_delivery_fee
      tax_amount
      service_fee
      pricing_version
      merchant_items_subtotal
      item_tax_amount
      commission_tax_amount
      service_fee_tax_amount
      client_charged_total
      stripe_receipt_url
      items_tax_exempt
      business_net_total
      total_amount
      currency
      fulfillment_timing
      preferred_delivery_time
      estimated_delivery_time
      promised_fulfill_by
      delivery_time_window_id
      delivery_time_windows(order_by: { is_confirmed: desc, created_at: desc }, limit: 5) {
        id
        slot_id
        preferred_date
        time_slot_start
        time_slot_end
        is_confirmed
        slot {
          id
          slot_name
          slot_type
          start_time
          end_time
        }
      }
      special_instructions
      requires_fast_delivery
      per_km_delivery_fee
      created_at
    }
  }
`;

// Query for fetching order data specifically for receipt generation
export const GET_ORDER_FOR_RECEIPT = gql`
  query GetOrderForReceipt($orderId: uuid!) {
    orders_by_pk(id: $orderId) {
      id
      order_number
      created_at
      updated_at
      current_status
      subtotal
      base_delivery_fee
      per_km_delivery_fee
      tax_amount
      service_fee
      pricing_version
      merchant_items_subtotal
      item_tax_amount
      commission_tax_amount
      service_fee_tax_amount
      client_charged_total
      stripe_receipt_url
      items_tax_exempt
      business_net_total
      payment_source
      cash_collected_at
      cash_collected_by_user_id
      merchant_cash_paid_at
      merchant_cash_paid_by_user_id
      merchant_cash_received_at
      merchant_cash_received_by_user_id
      merchant_cash_amount
      discount_amount
      tax_jurisdiction
      tax_breakdown
      tax_snapshot {
        status
        total_including_tax
        captured_total_including_tax
      }
      total_amount
      currency
      payment_status
      client {
        user_id
        user {
          first_name
          last_name
          email
          preferred_language
        }
      }
      business {
        user_id
        name
        gst_number
        qst_number
        user {
          preferred_language
        }
      }
      business_location {
        id
        name
        address {
          address_line_1
          address_line_2
          city
          state
          postal_code
          country
          instructions
        }
      }
      assigned_agent {
        user_id
        is_verified
        is_internal
        user {
          first_name
          last_name
          profile_picture_url
        }
      }
      delivery_address {
        address_line_1
        address_line_2
        city
        state
        postal_code
        country
        instructions
      }
      order_items {
        id
        item_name
        variant_name
        quantity
        unit_price
        total_price
        merchant_unit_price
      }
    }
  }
`;

// Query for fetching order data for shipping label generation
export const GET_ORDER_FOR_SHIPPING_LABEL = gql`
  query GetOrderForShippingLabel($orderId: uuid!) {
    orders_by_pk(id: $orderId) {
      id
      order_number
      current_status
      requires_fast_delivery
      preferred_delivery_time
      estimated_delivery_time
      special_instructions
      client {
        user_id
        user {
          first_name
          last_name
          email
          phone_number
        }
      }
      business {
        user_id
        name
      }
      business_location {
        id
        name
        address {
          address_line_1
          address_line_2
          city
          state
          postal_code
          country
          instructions
        }
      }
      delivery_address {
        address_line_1
        address_line_2
        city
        state
        postal_code
        country
        instructions
      }
      delivery_time_windows(limit: 5, order_by: { preferred_date: asc }) {
        id
        preferred_date
        time_slot_start
        time_slot_end
        is_confirmed
        slot {
          slot_name
          slot_type
        }
      }
      order_items {
        id
        item_name
        quantity
        item {
          weight
          weight_unit
          dimensions
        }
      }
    }
  }
`;

export const GET_ORDER_LABEL_PRINT_BY_ORDER = gql`
  query GetOrderLabelPrintByOrder($orderId: uuid!) {
    order_label_prints(
      where: { order_id: { _eq: $orderId } }
      limit: 1
    ) {
      id
      pdf_url
    }
  }
`;

export const INSERT_ORDER_LABEL_PRINT = gql`
  mutation InsertOrderLabelPrint(
    $orderId: uuid!
    $printedByUserId: uuid!
    $pdfUrl: String
  ) {
    insert_order_label_prints_one(
      object: {
        order_id: $orderId
        printed_by_user_id: $printedByUserId
        pdf_url: $pdfUrl
      }
    ) {
      id
    }
  }
`;

export const UPDATE_ORDER_LABEL_PRINT = gql`
  mutation UpdateOrderLabelPrint(
    $orderId: uuid!
    $printedByUserId: uuid!
    $printedAt: timestamptz!
    $pdfUrl: String
  ) {
    update_order_label_prints(
      where: { order_id: { _eq: $orderId } }
      _set: {
        printed_at: $printedAt
        printed_by_user_id: $printedByUserId
        pdf_url: $pdfUrl
      }
    ) {
      affected_rows
    }
  }
`;
