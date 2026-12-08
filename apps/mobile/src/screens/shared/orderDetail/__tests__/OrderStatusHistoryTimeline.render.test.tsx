import { screen } from '@testing-library/react-native';
import { renderWithProviders } from '@/__tests__/test-utils';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { OrderStatusHistoryTimeline } from '../OrderStatusHistoryTimeline';

const entries = [
  {
    id: 'h1',
    status: 'cancelled',
    previous_status: 'confirmed',
    notes: 'Order cancelled by business. QA ready-reminder teardown',
    created_at: '2026-12-06T20:17:00.000Z',
    changed_by_type: 'business',
    changed_by_user: { first_name: 'Samuel', last_name: 'Besong' },
  },
  {
    id: 'h0',
    status: 'assigned_to_agent',
    previous_status: null,
    notes: null,
    created_at: '2026-12-06T20:14:00.000Z',
    changed_by_type: 'system',
  },
] as never;

describe('OrderStatusHistoryTimeline (buyer)', () => {
  it('shows status labels and times, never staff notes or names', async () => {
    await renderWithProviders(
      <ThemeProvider>
        <OrderStatusHistoryTimeline entries={entries} locale="en" />
      </ThemeProvider>
    );
    expect(screen.queryByText(/QA ready-reminder/)).toBeNull();
    expect(screen.queryByText(/Samuel/)).toBeNull();
    expect(screen.queryByText(/Updated by/)).toBeNull();
    expect(screen.queryByText('assigned_to_agent')).toBeNull();
  });
});
