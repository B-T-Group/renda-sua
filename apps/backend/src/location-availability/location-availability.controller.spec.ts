import { HttpException } from '@nestjs/common';
import { LocationAvailabilityController } from './location-availability.controller';

describe('LocationAvailabilityController', () => {
  const access = { resolve: jest.fn() };
  const acceptance = {
    getLocationAvailability: jest.fn(),
    pauseLocation: jest.fn(),
    resumeLocation: jest.fn(),
  };
  const controller = new LocationAvailabilityController(
    acceptance as any,
    access as any
  );
  const status = {
    location_id: 'loc-1',
    accepting_orders: true,
    paused_until: null,
    business_accepting_orders: true,
    business_paused_until: null,
    effective_accepting: true,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    access.resolve.mockResolvedValue({ via: 'delegate' });
    acceptance.getLocationAvailability.mockResolvedValue(status);
  });

  it('reads status with orders.read access', async () => {
    await expect(controller.status('loc-1')).resolves.toEqual({
      success: true,
      ...status,
    });
    expect(access.resolve).toHaveBeenCalledWith('loc-1', 'read');
  });

  it('pauses with orders.manage access', async () => {
    acceptance.getLocationAvailability.mockResolvedValue({
      ...status,
      accepting_orders: false,
      effective_accepting: false,
    });
    await controller.pause('loc-1', { duration: '15m' });
    expect(access.resolve).toHaveBeenCalledWith('loc-1', 'manage');
    expect(acceptance.pauseLocation).toHaveBeenCalledWith('loc-1', '15m');
  });

  it('rejects an unknown duration', async () => {
    await expect(controller.pause('loc-1', { duration: '2h' })).rejects.toBeInstanceOf(
      HttpException
    );
    expect(acceptance.pauseLocation).not.toHaveBeenCalled();
  });

  it('resumes this location only', async () => {
    await controller.resume('loc-1');
    expect(access.resolve).toHaveBeenCalledWith('loc-1', 'manage');
    expect(acceptance.resumeLocation).toHaveBeenCalledWith('loc-1');
  });
});
