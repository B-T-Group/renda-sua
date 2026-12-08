import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeliveryTimeSlot } from '../types/deliveryWindow';

const api = vi.hoisted(() => ({
  fetchDeliverySlots: vi.fn(),
  fetchDeliverySlotsRange: vi.fn(),
  fetchNextAvailableDay: vi.fn(),
}));
vi.mock('../services/deliveryWindowsApi', () => api);

import { resolveBookableCalendar } from './usePlaceOrderDeliveryWindow';

const params = {
  countryCode: 'CM',
  stateCode: 'Littoral',
  isFastDelivery: false,
  businessLocationId: 'loc-1',
};

function slot(over: Partial<DeliveryTimeSlot> = {}): DeliveryTimeSlot {
  return {
    id: 's1',
    slot_name: 'Morning',
    slot_type: 'standard',
    start_time: '08:00:00',
    end_time: '12:00:00',
    is_available: true,
    available_capacity: 3,
    ...over,
  };
}

function rangeFor(startDate: string, days: number, open: Record<string, DeliveryTimeSlot[]>) {
  return Array.from({ length: days }, (_, i) => {
    const d = new Date(`${startDate}T12:00:00`);
    d.setDate(d.getDate() + i);
    const date = d.toISOString().slice(0, 10);
    return { date, slots: open[date] ?? [] };
  });
}

describe('resolveBookableCalendar', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-08T15:00:00'));
    Object.values(api).forEach((m) => m.mockReset());
  });

  it('loads the 21-day horizon with ONE range request (no per-day requests)', async () => {
    api.fetchDeliverySlotsRange.mockImplementation(async (p: { startDate: string; days: number }) =>
      rangeFor(p.startDate, p.days, { '2026-12-10': [slot()], '2026-12-12': [slot({ id: 's2' })] })
    );

    const cal = await resolveBookableCalendar(params);

    expect(api.fetchDeliverySlotsRange).toHaveBeenCalledTimes(1);
    expect(api.fetchDeliverySlotsRange).toHaveBeenCalledWith({
      ...params,
      startDate: '2026-12-08',
      days: 21,
    });
    expect(api.fetchDeliverySlots).not.toHaveBeenCalled();
    expect(api.fetchNextAvailableDay).not.toHaveBeenCalled();
    expect(cal.days).toEqual(['2026-12-10', '2026-12-12']);
    expect(cal.firstDate).toBe('2026-12-10');
    expect(cal.firstSlots.map((s) => s.id)).toEqual(['s1']);
  });

  it('skips days whose slots are full or too soon', async () => {
    api.fetchDeliverySlotsRange.mockImplementation(async (p: { startDate: string; days: number }) =>
      rangeFor(p.startDate, p.days, {
        '2026-12-08': [slot({ is_available: false })],
        '2026-12-09': [slot({ available_capacity: 0 })],
        '2026-12-11': [slot()],
      })
    );
    const cal = await resolveBookableCalendar(params);
    expect(cal.days).toEqual(['2026-12-11']);
  });

  it('store closed all horizon: 2 calls total (range, then next available day)', async () => {
    api.fetchDeliverySlotsRange.mockImplementation(async (p: { startDate: string; days: number }) =>
      rangeFor(p.startDate, p.days, {})
    );
    api.fetchNextAvailableDay.mockResolvedValue({ date: '2027-01-15', slots: [slot()] });

    const cal = await resolveBookableCalendar(params);

    expect(api.fetchDeliverySlotsRange).toHaveBeenCalledTimes(1);
    expect(api.fetchNextAvailableDay).toHaveBeenCalledTimes(1);
    expect(api.fetchDeliverySlots).not.toHaveBeenCalled();
    expect(cal.days).toEqual(['2027-01-15']);
    expect(cal.firstDate).toBe('2027-01-15');
  });

  it('no slots anywhere: empty calendar', async () => {
    api.fetchDeliverySlotsRange.mockResolvedValue([]);
    api.fetchNextAvailableDay.mockResolvedValue(null);
    const cal = await resolveBookableCalendar(params);
    expect(cal.days).toEqual([]);
    expect(cal.firstDate).toBeNull();
  });

  it('a failed range lookup counts as no slots, then asks for the next available day', async () => {
    api.fetchDeliverySlotsRange.mockRejectedValue(Object.assign(new Error('boom'), { status: 500 }));
    api.fetchNextAvailableDay.mockResolvedValue({ date: '2026-12-20', slots: [slot()] });

    const cal = await resolveBookableCalendar(params);

    expect(api.fetchDeliverySlots).not.toHaveBeenCalled();
    expect(cal.days).toEqual(['2026-12-20']);
  });

  it('falls back to per-day requests only when the backend has no range endpoint (404)', async () => {
    api.fetchDeliverySlotsRange.mockRejectedValue(Object.assign(new Error('Not Found'), { status: 404 }));
    api.fetchDeliverySlots.mockImplementation(async (p: { date: string }) =>
      p.date === '2026-12-09' ? [slot()] : []
    );

    const cal = await resolveBookableCalendar(params);

    expect(api.fetchDeliverySlots).toHaveBeenCalledTimes(21);
    expect(cal.days).toEqual(['2026-12-09']);
  });
});
