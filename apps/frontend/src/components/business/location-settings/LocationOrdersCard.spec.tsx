import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import LocationOrdersCard from './LocationOrdersCard';

const mockAvailability = {
  accepting: true,
  pausedUntil: null as string | null,
  loading: false,
  pause: jest.fn(),
  resume: jest.fn(),
};

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    i18n: { language: 'en' },
    t: (key: string, fallback?: string | { defaultValue: string; time: string }) =>
      typeof fallback === 'string'
        ? fallback
        : fallback
          ? fallback.defaultValue.replace('{{time}}', fallback.time)
          : key,
  }),
}));

jest.mock('../../../hooks/useBusinessAvailability', () => ({
  useBusinessAvailability: () => mockAvailability,
}));

jest.mock('../../../hooks/useLocationAvailability', () => ({
  useLocationAvailability: () => ({
    data: {
      accepting_orders: mockAvailability.accepting,
      paused_until: mockAvailability.pausedUntil,
      effective_accepting: mockAvailability.accepting,
      business_accepting_orders: true,
      business_paused_until: null,
    },
    loading: mockAvailability.loading,
    pause: mockAvailability.pause,
    resume: mockAvailability.resume,
  }),
}));

describe('LocationOrdersCard', () => {
  beforeEach(() => {
    mockAvailability.accepting = true;
    mockAvailability.pausedUntil = null;
    mockAvailability.pause.mockReset();
    mockAvailability.resume.mockReset();
  });

  it('pauses orders from a location and says it covers every location', () => {
    render(<LocationOrdersCard allLocations />);
    expect(screen.getByText('Accepting orders')).toBeInTheDocument();
    expect(screen.getByText('Applies to all your locations.')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('location-pause'));
    fireEvent.click(screen.getByText('1 hour'));
    expect(mockAvailability.pause).toHaveBeenCalledWith('1h');
  });

  it('resumes a paused store and hides the all-locations line with one location', () => {
    mockAvailability.accepting = false;
    render(<LocationOrdersCard allLocations={false} />);
    expect(screen.getByText('Orders paused')).toBeInTheDocument();
    expect(screen.queryByText('Applies to all your locations.')).toBeNull();
    fireEvent.click(screen.getByTestId('location-resume'));
    expect(mockAvailability.resume).toHaveBeenCalled();
  });
});
