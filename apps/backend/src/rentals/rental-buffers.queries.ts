export const RENTAL_BUFFER_CONFIG_ROWS = `
  query RentalBufferConfig($keys: [String!]!, $country: String!) {
    application_configurations(
      where: {
        config_key: { _in: $keys }
        status: { _eq: "active" }
        _or: [{ country_code: { _eq: $country } }, { country_code: { _is_null: true } }]
      }
      order_by: { version: desc }
    ) {
      config_key country_code boolean_value number_value
    }
  }
`;

export const LISTING_BUFFER_CONTEXT = `
  query RentalListingBufferContext($ids: [uuid!]!) {
    rental_location_listings(where: { id: { _in: $ids } }) {
      id
      pickup_window_hours
      return_buffer_hours
      business_location {
        rental_pickup_window_hours
        rental_return_buffer_hours
        address { country }
        business { rental_pickup_window_hours rental_return_buffer_hours }
      }
    }
    rental_bookings(
      where: {
        rental_location_listing_id: { _in: $ids }
        status: { _in: [active, awaiting_return] }
      }
    ) {
      id
      rental_location_listing_id
      units_booked
    }
  }
`;

export const GET_BUSINESS_RENTAL_BUFFER_SETTINGS = `
  query BusinessRentalBufferSettings($id: uuid!) {
    businesses_by_pk(id: $id) {
      id
      rental_pickup_window_hours
      rental_return_buffer_hours
      business_locations(
        where: { is_active: { _eq: true } }
        order_by: [{ is_primary: desc }, { name: asc }]
      ) {
        id
        name
        is_primary
        rental_pickup_window_hours
        rental_return_buffer_hours
        address { country }
      }
    }
  }
`;

export const UPDATE_BUSINESS_RENTAL_BUFFER_SETTINGS = `
  mutation UpdateBusinessRentalBufferSettings($id: uuid!, $set: businesses_set_input!) {
    update_businesses_by_pk(pk_columns: { id: $id }, _set: $set) { id }
  }
`;
