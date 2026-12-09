import { Injectable, Logger } from '@nestjs/common';
import { DateTime } from 'luxon';
import type { DayName } from '../common/operating-hours.util';
import {
  getDayHours,
  getDayNameForIndex,
  isSlotFullyWithinHours,
  normalizeOperatingHours,
} from '../common/operating-hours.util';
import { DedicatedAgentsConfigService } from '../dedicated-agents/dedicated-agents-config.service';
import { slotKeyFromSlotName } from '../dedicated-agents/dedicated-slot.util';
import { DeliveryConfigService } from '../delivery-configs/delivery-configs.service';
import { HasuraSystemService } from '../hasura/hasura-system.service';

/** Sentinel state for country-level default slots used when a state has none. */
export const DEFAULT_DELIVERY_SLOT_STATE = '__DEFAULT__';

export interface DeliveryTimeSlot {
  id: string;
  country_code: string;
  state?: string;
  slot_name: string;
  slot_type: 'standard' | 'fast';
  start_time: string;
  end_time: string;
  is_active: boolean;
  max_orders_per_slot: number;
  display_order: number;
}

export interface AvailableSlot extends DeliveryTimeSlot {
  available_capacity: number;
  is_available: boolean;
}

export interface SlotCapacity {
  slot_id: string;
  date: string;
  total_capacity: number;
  booked_count: number;
  available_capacity: number;
}

/**
 * Order statuses whose delivery window no longer holds a slot place.
 * Windows rows are kept for history; capacity only counts live orders.
 */
export const SLOT_RELEASING_ORDER_STATUSES = [
  'cancelled',
  'failed',
  'refunded',
] as const;

@Injectable()
export class DeliverySlotsService {
  private readonly logger = new Logger(DeliverySlotsService.name);

  constructor(
    private readonly hasuraSystemService: HasuraSystemService,
    private readonly deliveryConfigService: DeliveryConfigService,
    private readonly dedicatedAgentsConfig: DedicatedAgentsConfigService
  ) {}

  /**
   * Get available delivery time slots for a specific location and date
   * Optimized to batch capacity checks in a single query
   * @param timezone - Optional IANA timezone (e.g. 'Africa/Libreville'). If not provided, fetched from country_delivery_configs.
   * @param businessLocationId - When provided, slots are additionally filtered to only those
   * fully contained within the business location's operating hours for the day of `date`.
   */
  async getAvailableSlots(
    countryCode: string,
    stateCode: string,
    date: string,
    isFastDelivery = false,
    timezone?: string,
    businessLocationId?: string
  ): Promise<AvailableSlot[]> {
    try {
      const slotType = isFastDelivery ? 'fast' : 'standard';
      const slots = await this.resolveSlotsForLocation(
        countryCode,
        stateCode,
        slotType
      );
      if (slots.length === 0) return [];

      const slotsWithinBusinessHours = businessLocationId
        ? await this.filterSlotsByBusinessHours(slots, businessLocationId, date)
        : slots;
      if (slotsWithinBusinessHours.length === 0) return [];

      const enabledSlots =
        businessLocationId && !isFastDelivery
          ? await this.filterSlotsByPickupSlots(
              slotsWithinBusinessHours,
              businessLocationId,
              countryCode
            )
          : slotsWithinBusinessHours;
      if (enabledSlots.length === 0) return [];

      return this.attachCapacityAndAvailability(
        countryCode,
        date,
        enabledSlots,
        timezone
      );
    } catch (error) {
      this.logger.error('Failed to get available slots:', error);
      throw error;
    }
  }

  private async resolveSlotsForLocation(
    countryCode: string,
    stateCode: string,
    slotType: string
  ): Promise<DeliveryTimeSlot[]> {
    const stateSlots = await this.fetchActiveSlots(
      countryCode,
      stateCode,
      slotType
    );
    if (stateSlots.length > 0) return stateSlots;

    const defaultSlots = await this.fetchActiveSlots(
      countryCode,
      DEFAULT_DELIVERY_SLOT_STATE,
      slotType
    );
    if (defaultSlots.length > 0) {
      this.logger.warn(
        `No ${slotType} slots for ${countryCode}/${stateCode}; using ${DEFAULT_DELIVERY_SLOT_STATE}`
      );
    }
    return defaultSlots;
  }

  private async fetchActiveSlots(
    countryCode: string,
    state: string,
    slotType: string
  ): Promise<DeliveryTimeSlot[]> {
    const slotsQuery = `
      query GetAvailableSlots($country_code: bpchar!, $state: String!, $slot_type: String!) {
        delivery_time_slots(
          where: {
            country_code: { _eq: $country_code },
            state: { _eq: $state },
            slot_type: { _eq: $slot_type },
            is_active: { _eq: true }
          },
          order_by: { display_order: asc }
        ) {
          id
          country_code
          state
          slot_name
          slot_type
          start_time
          end_time
          is_active
          max_orders_per_slot
          display_order
        }
      }
    `;
    const slotsResponse = await this.hasuraSystemService.executeQuery(
      slotsQuery,
      { country_code: countryCode, state, slot_type: slotType }
    );
    return slotsResponse.delivery_time_slots || [];
  }

  private async attachCapacityAndAvailability(
    countryCode: string,
    date: string,
    slots: DeliveryTimeSlot[],
    timezone?: string
  ): Promise<AvailableSlot[]> {
    const slotIds = slots.map((slot) => slot.id);
    const capacityResponse = await this.hasuraSystemService.executeQuery(
      `
        query GetSlotCapacities(
          $slot_ids: [uuid!]!
          $date: date!
          $released_statuses: [order_status!]!
        ) {
          delivery_time_slots(where: { id: { _in: $slot_ids } }) {
            id
            max_orders_per_slot
          }
          delivery_time_windows(
            where: {
              slot_id: { _in: $slot_ids },
              preferred_date: { _eq: $date },
              order: { current_status: { _nin: $released_statuses } }
            }
          ) {
            slot_id
          }
        }
      `,
      {
        slot_ids: slotIds,
        date,
        released_statuses: [...SLOT_RELEASING_ORDER_STATUSES],
      }
    );

    const slotCapacityMap = new Map<string, number>();
    (capacityResponse.delivery_time_slots || []).forEach((slot: any) => {
      slotCapacityMap.set(slot.id, slot.max_orders_per_slot || 0);
    });
    const bookingCountMap = new Map<string, number>();
    (capacityResponse.delivery_time_windows || []).forEach((window: any) => {
      const slotId = window.slot_id;
      bookingCountMap.set(slotId, (bookingCountMap.get(slotId) || 0) + 1);
    });

    const resolvedTimezone =
      timezone ??
      (await this.deliveryConfigService.getTimezone(countryCode)) ??
      'Africa/Libreville';
    const twoHoursFromNow = DateTime.now()
      .plus({ hours: 2 })
      .toUTC()
      .toJSDate();

    return this.buildAvailableSlots(
      date,
      slots,
      slotCapacityMap,
      bookingCountMap,
      resolvedTimezone,
      twoHoursFromNow
    );
  }

  /**
   * Shared by the per-day and range paths so both compute capacity, lead time
   * and `is_available` identically.
   */
  private buildAvailableSlots(
    date: string,
    slots: DeliveryTimeSlot[],
    slotCapacityMap: Map<string, number>,
    bookingCountMap: Map<string, number>,
    timezone: string,
    twoHoursFromNow: Date
  ): Promise<AvailableSlot[]> {
    return Promise.all(
      slots.map(async (slot) => {
        const totalCapacity =
          slotCapacityMap.get(slot.id) || slot.max_orders_per_slot || 0;
        const bookedCount = bookingCountMap.get(slot.id) || 0;
        const availableCapacity = Math.max(0, totalCapacity - bookedCount);
        const isSlotInFuture = await this.isSlotAtLeast2HoursInFuture(
          date,
          slot.start_time,
          timezone,
          twoHoursFromNow
        );
        return {
          ...slot,
          available_capacity: availableCapacity,
          is_available: availableCapacity > 0 && isSlotInFuture,
        };
      })
    );
  }

  /**
   * Check slot capacity for a specific date
   */
  async checkSlotCapacity(slotId: string, date: string): Promise<SlotCapacity> {
    try {
      const query = `
        query CheckSlotCapacity(
          $slot_id: uuid!
          $date: date!
          $released_statuses: [order_status!]!
        ) {
          delivery_time_slots_by_pk(id: $slot_id) {
            id
            max_orders_per_slot
          }
          delivery_time_windows_aggregate(
            where: {
              slot_id: { _eq: $slot_id },
              preferred_date: { _eq: $date },
              order: { current_status: { _nin: $released_statuses } }
            }
          ) {
            aggregate {
              count
            }
          }
        }
      `;

      const response = await this.hasuraSystemService.executeQuery(query, {
        slot_id: slotId,
        date: date,
        released_statuses: [...SLOT_RELEASING_ORDER_STATUSES],
      });

      const slot = response.delivery_time_slots_by_pk;
      const bookedCount =
        response.delivery_time_windows_aggregate?.aggregate?.count || 0;
      const totalCapacity = slot?.max_orders_per_slot || 0;
      const availableCapacity = Math.max(0, totalCapacity - bookedCount);

      return {
        slot_id: slotId,
        date,
        total_capacity: totalCapacity,
        booked_count: bookedCount,
        available_capacity: availableCapacity,
      };
    } catch (error) {
      this.logger.error('Failed to check slot capacity:', error);
      throw error;
    }
  }

  /**
   * Available slots for `days` consecutive calendar dates starting at
   * `startDate`, in one pass. Same rules as {@link getAvailableSlots} for every
   * date: slot set (state, then `__DEFAULT__`), business-location operating
   * hours for that weekday, enabled pickup slots, capacity (live windows only)
   * and the 2-hour lead time in the country's timezone. Slots are returned for
   * every date, bookable or not, so callers decide with `is_available` exactly
   * as they do for the per-day endpoint.
   *
   * Query count is constant in `days`: slots (1-2), operating hours (0-1),
   * pickup slots (0-2) and one capacity query for the whole range.
   */
  async getAvailableSlotsForRange(
    countryCode: string,
    stateCode: string,
    startDate: string,
    days: number,
    isFastDelivery = false,
    timezone?: string,
    businessLocationId?: string
  ): Promise<Array<{ date: string; slots: AvailableSlot[] }>> {
    try {
      const dates = this.buildDateRange(startDate, days);
      const slotType = isFastDelivery ? 'fast' : 'standard';
      const slots = await this.resolveSlotsForLocation(
        countryCode,
        stateCode,
        slotType
      );
      const empty = () => dates.map((date) => ({ date, slots: [] }));
      if (slots.length === 0) return empty();

      const normalizedHours = businessLocationId
        ? await this.loadNormalizedOperatingHours(businessLocationId)
        : null;
      const enabledSlots =
        businessLocationId && !isFastDelivery
          ? await this.filterSlotsByPickupSlots(
              slots,
              businessLocationId,
              countryCode
            )
          : slots;
      const slotsByDate = new Map<string, DeliveryTimeSlot[]>(
        dates.map((date) => [
          date,
          this.slotsWithinHoursForDate(enabledSlots, normalizedHours, date),
        ])
      );
      const slotIds = Array.from(
        new Set(
          Array.from(slotsByDate.values()).flatMap((list) =>
            list.map((slot) => slot.id)
          )
        )
      );
      if (slotIds.length === 0) return empty();

      const { capacity, bookings } = await this.loadRangeCapacity(
        slotIds,
        dates[0],
        dates[dates.length - 1]
      );
      const resolvedTimezone =
        timezone ??
        (await this.deliveryConfigService.getTimezone(countryCode)) ??
        'Africa/Libreville';
      const twoHoursFromNow = DateTime.now()
        .plus({ hours: 2 })
        .toUTC()
        .toJSDate();

      return Promise.all(
        dates.map(async (date) => {
          const daySlots = slotsByDate.get(date) ?? [];
          if (daySlots.length === 0) return { date, slots: [] };
          return {
            date,
            slots: await this.buildAvailableSlots(
              date,
              daySlots,
              capacity,
              bookings.get(date) ?? new Map<string, number>(),
              resolvedTimezone,
              twoHoursFromNow
            ),
          };
        })
      );
    } catch (error) {
      this.logger.error('Failed to get available slots for range:', error);
      throw error;
    }
  }

  /** `days` consecutive YYYY-MM-DD dates from `startDate` (plain calendar dates). */
  private buildDateRange(startDate: string, days: number): string[] {
    const start = DateTime.fromISO(startDate, { zone: 'utc' });
    if (!start.isValid) {
      throw new Error(`Invalid start date: ${startDate}`);
    }
    return Array.from({ length: days }, (_, offset) =>
      start.plus({ days: offset }).toFormat('yyyy-MM-dd')
    );
  }

  /**
   * One query for the whole range. Uses
   * idx_delivery_time_windows_slot_date (slot_id, preferred_date).
   */
  private async loadRangeCapacity(
    slotIds: string[],
    fromDate: string,
    toDate: string
  ): Promise<{
    capacity: Map<string, number>;
    bookings: Map<string, Map<string, number>>;
  }> {
    const response = await this.hasuraSystemService.executeQuery(
      `
        query GetSlotCapacitiesForRange(
          $slot_ids: [uuid!]!
          $from_date: date!
          $to_date: date!
          $released_statuses: [order_status!]!
        ) {
          delivery_time_slots(where: { id: { _in: $slot_ids } }) {
            id
            max_orders_per_slot
          }
          delivery_time_windows(
            where: {
              slot_id: { _in: $slot_ids },
              preferred_date: { _gte: $from_date, _lte: $to_date },
              order: { current_status: { _nin: $released_statuses } }
            }
          ) {
            slot_id
            preferred_date
          }
        }
      `,
      {
        slot_ids: slotIds,
        from_date: fromDate,
        to_date: toDate,
        released_statuses: [...SLOT_RELEASING_ORDER_STATUSES],
      }
    );
    const capacity = new Map<string, number>();
    (response.delivery_time_slots || []).forEach((slot: any) => {
      capacity.set(slot.id, slot.max_orders_per_slot || 0);
    });
    const bookings = new Map<string, Map<string, number>>();
    (response.delivery_time_windows || []).forEach((window: any) => {
      const day = String(window.preferred_date).slice(0, 10);
      const perSlot = bookings.get(day) ?? new Map<string, number>();
      perSlot.set(window.slot_id, (perSlot.get(window.slot_id) || 0) + 1);
      bookings.set(day, perSlot);
    });
    return { capacity, bookings };
  }

  /**
   * Get all delivery time slots for a location (for admin purposes)
   */
  async getAllSlots(
    countryCode: string,
    stateCode?: string
  ): Promise<DeliveryTimeSlot[]> {
    try {
      const whereClause: any = {
        country_code: { _eq: countryCode },
        ...(stateCode && { state: { _eq: stateCode } }),
      };

      const query = `
        query GetAllSlots($where: delivery_time_slots_bool_exp!) {
          delivery_time_slots(
            where: $where,
            order_by: [{ slot_type: asc }, { display_order: asc }]
          ) {
            id
            country_code
            state
            slot_name
            slot_type
            start_time
            end_time
            is_active
            max_orders_per_slot
            display_order
          }
        }
      `;

      const response = await this.hasuraSystemService.executeQuery(query, {
        where: whereClause,
      });

      return response.delivery_time_slots || [];
    } catch (error) {
      this.logger.error('Failed to get all slots:', error);
      throw error;
    }
  }

  /**
   * Get the next available delivery day (today or in the future)
   * Returns all available slots for the first day that has available slots, or null if none found
   * Dates are calculated in the country's timezone. If current time is noon or later, search starts from the next day.
   */
  async getNextAvailableDay(
    countryCode: string,
    stateCode: string,
    isFastDelivery = false,
    businessLocationId?: string
  ): Promise<{ date: string; slots: AvailableSlot[] } | null> {
    try {
      // Get timezone from country_delivery_configs
      const timezone =
        (await this.deliveryConfigService.getTimezone(countryCode)) ||
        'Africa/Libreville';

      const nowInTimezone = DateTime.now().setZone(timezone);
      const startDayOffset = nowInTimezone.hour >= 12 ? 1 : 0;
      const maxDaysToCheck = 30; // Check up to 30 days in the future

      for (
        let dayOffset = startDayOffset;
        dayOffset < maxDaysToCheck;
        dayOffset++
      ) {
        const checkDate = nowInTimezone.plus({ days: dayOffset });
        const dateStr = checkDate.toFormat('yyyy-MM-dd');

        const slots = await this.getAvailableSlots(
          countryCode,
          stateCode,
          dateStr,
          isFastDelivery,
          timezone,
          businessLocationId
        );

        // Filter to only available slots (is_available === true and available_capacity > 0)
        const availableSlots = slots.filter(
          (slot) => slot.is_available && slot.available_capacity > 0
        );

        if (availableSlots.length > 0) {
          return {
            date: dateStr,
            slots: availableSlots,
          };
        }
      }

      // No available slots found within the search window
      return null;
    } catch (error) {
      this.logger.error('Failed to get next available day:', error);
      throw error;
    }
  }

  /**
   * Filters slots down to those fully contained within the business location's
   * operating hours for the day-of-week of `date`. If the location has no hours
   * configured, all slots pass through unfiltered.
   */
  private async filterSlotsByBusinessHours(
    slots: DeliveryTimeSlot[],
    businessLocationId: string,
    date: string
  ): Promise<DeliveryTimeSlot[]> {
    const normalized = await this.loadNormalizedOperatingHours(
      businessLocationId
    );
    return this.slotsWithinHoursForDate(slots, normalized, date);
  }

  private async loadNormalizedOperatingHours(
    businessLocationId: string
  ): Promise<ReturnType<typeof normalizeOperatingHours>> {
    const rawHours = await this.getBusinessLocationOperatingHours(
      businessLocationId
    );
    return normalizeOperatingHours(rawHours);
  }

  /** Shared by the per-day and range paths (same weekday rule). */
  private slotsWithinHoursForDate(
    slots: DeliveryTimeSlot[],
    normalized: ReturnType<typeof normalizeOperatingHours>,
    date: string
  ): DeliveryTimeSlot[] {
    if (!normalized) return slots;
    const dayName = this.getDayNameForDate(date);
    const dayHours = getDayHours(normalized, dayName);
    return slots.filter((slot) =>
      isSlotFullyWithinHours(dayHours, slot.start_time, slot.end_time)
    );
  }

  /**
   * #594 AC-B5: client slot lists show only the business's enabled pickup
   * slots. Only behind `dedicated_agents_enabled`; with the flag off the list
   * is exactly what it was. A slot without a pickup-slot row is on (default).
   */
  private async filterSlotsByPickupSlots(
    slots: DeliveryTimeSlot[],
    businessLocationId: string,
    countryCode: string
  ): Promise<DeliveryTimeSlot[]> {
    if (!(await this.dedicatedAgentsConfig.isEnabled(countryCode)))
      return slots;
    const response = await this.hasuraSystemService.executeQuery<{
      business_location_pickup_slots: Array<{
        slot_key: string;
        is_enabled: boolean;
      }>;
    }>(
      `
        query BusinessLocationDisabledPickupSlots($id: uuid!) {
          business_location_pickup_slots(
            where: { business_location_id: { _eq: $id }, is_enabled: { _eq: false } }
          ) {
            slot_key
            is_enabled
          }
        }
      `,
      { id: businessLocationId }
    );
    const disabled = new Set(
      (response?.business_location_pickup_slots ?? [])
        .filter((row) => row.is_enabled === false)
        .map((row) => row.slot_key)
    );
    if (disabled.size === 0) return slots;
    return slots.filter((slot) => {
      const key = slotKeyFromSlotName(slot.slot_name);
      return !key || !disabled.has(key);
    });
  }

  private async getBusinessLocationOperatingHours(
    businessLocationId: string
  ): Promise<unknown> {
    const query = `
      query BusinessLocationHours($id: uuid!) {
        business_locations_by_pk(id: $id) {
          operating_hours
        }
      }
    `;
    const response = await this.hasuraSystemService.executeQuery(query, {
      id: businessLocationId,
    });
    return response.business_locations_by_pk?.operating_hours ?? null;
  }

  /** `date` (YYYY-MM-DD) is a plain calendar date, so its day-of-week is timezone-independent. */
  private getDayNameForDate(date: string): DayName {
    const [year, month, day] = date.split('-').map(Number);
    return getDayNameForIndex(new Date(year, month - 1, day).getDay());
  }

  /**
   * Create a date-time in the specified timezone and convert it to UTC for comparison
   * @param date - Date string (YYYY-MM-DD)
   * @param time - Time string (HH:MM:SS or HH:MM)
   * @param timezone - IANA timezone identifier (e.g., 'Africa/Libreville')
   * @param twoHoursFromNow - Date object representing current time + 2 hours in UTC
   * @returns true if the slot is at least 2 hours in the future
   */
  private async isSlotAtLeast2HoursInFuture(
    date: string,
    time: string,
    timezone: string,
    twoHoursFromNow: Date
  ): Promise<boolean> {
    try {
      // Parse date string (YYYY-MM-DD)
      const [year, month, day] = date.split('-').map(Number);

      // Parse time string (HH:MM:SS or HH:MM)
      const timeParts = time.split(':');
      const hours = parseInt(timeParts[0], 10);
      const minutes = parseInt(timeParts[1], 10);

      // Create a DateTime in the specified timezone with the given date and time
      const dateTimeInTimezone = DateTime.fromObject(
        {
          year,
          month,
          day,
          hour: hours,
          minute: minutes,
          second: 0,
        },
        { zone: timezone }
      );

      if (!dateTimeInTimezone.isValid) {
        this.logger.warn(
          `Invalid datetime created in timezone ${timezone}: ${dateTimeInTimezone.invalidReason}`
        );
        return false;
      }

      // Convert to UTC and compare with twoHoursFromNow
      const slotDateTimeUTC = dateTimeInTimezone.toUTC().toJSDate();

      // Slot is available if it's at least 2 hours in the future
      return slotDateTimeUTC >= twoHoursFromNow;
    } catch (error: any) {
      this.logger.error(
        `Error checking if slot is in future: ${error.message}`
      );
      return false;
    }
  }
}
