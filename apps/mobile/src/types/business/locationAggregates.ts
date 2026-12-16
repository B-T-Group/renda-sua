/** Per-location stats from GET /dashboard/location-aggregates. */
export interface LocationAggregate {
  locationId: string;
  itemCount: number;
  sales30dAmount: number;
  sales30dCount: number;
  salesTodayAmount: number;
  salesTodayCount: number;
  openOrderCount: number;
  lowStockCount: number;
  views7d: number;
  rentalListingCount: number;
  pendingRentalRequestCount: number;
  activeRentalCount: number;
  rentalHandoversToday: number;
}

export interface LocationAggregatesData {
  salesWindowStart: string;
  salesWindowDays: number;
  locations: LocationAggregate[];
}

export interface LocationAggregatesResponse {
  success: boolean;
  data: LocationAggregatesData;
}
