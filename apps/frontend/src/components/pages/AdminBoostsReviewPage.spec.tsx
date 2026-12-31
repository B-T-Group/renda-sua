import { ThemeProvider } from '@mui/material/styles';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { theme } from '../../theme/theme';
import AdminBoostsReviewPage from './admin/AdminBoostsReviewPage';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    i18n: { language: 'en' },
    t: (key: string, d?: unknown, o?: Record<string, unknown>) => {
      const s = typeof d === 'string' ? d : key;
      const vars = typeof d === 'object' ? d : o;
      return vars ? s.replace(/\{\{(\w+)\}\}/g, (_: string, k: string) => String(vars[k])) : s;
    },
  }),
}));

const mockClient = { get: jest.fn(), post: jest.fn() };
jest.mock('../../hooks/useApiClient', () => ({ useApiClient: () => mockClient }));
let mockAllowed = true;
let mockSuperuser = false;
jest.mock('../../hooks/usePermissions', () => ({ usePermission: () => mockAllowed, usePermissions: () => ({ isSuperuser: mockSuperuser }) }));
const mockNavigate = jest.fn();
jest.mock('react-router-dom', () => ({ ...jest.requireActual('react-router-dom'), useNavigate: () => mockNavigate }));

const base = {
  business_id: 'b',
  business_location_id: 'l',
  package_id: 'boost_7d',
  currency: 'CAD',
  ad_budget_amount: 23,
  fee_amount: 4.6,
  total_amount: 27.6,
  meta_spend_cad: 23,
  meta_spend_to_date_cad: 0,
  paid_at: '2026-12-17T20:13:00Z',
  approved_at: null,
  submitted_at: null,
  meta_effective_status: null,
  rejection_reason: null,
  ops_notes: null,
  meta_campaign_id: null,
  updated_at: '2026-12-17T20:13:00Z',
  business: { name: 'Aftermath Shop' },
  business_location: { name: 'Aftermath Shop Downtown' },
};
const queue = [
  { ...base, id: 'r1', status: 'in_review' },
  { ...base, id: 's1', status: 'submitted', business: { name: 'Blasong' }, meta_campaign_id: '120251', meta_effective_status: 'PAUSED', ops_notes: 'Catalog ok' },
  { ...base, id: 'm1', status: 'in_meta_review', business: { name: 'Meta Wait' } },
  { ...base, id: 'a1', status: 'active', business: { name: 'Live Store' }, meta_spend_to_date_cad: 5.75, meta_effective_status: 'ACTIVE' },
  { ...base, id: 'p1', status: 'paused', business: { name: 'Paused Store' }, meta_spend_to_date_cad: 10, meta_effective_status: 'PAUSED' },
];

function renderPage() {
  return render(
    <ThemeProvider theme={theme}>
      <MemoryRouter>
        <AdminBoostsReviewPage />
      </MemoryRouter>
    </ThemeProvider>
  );
}

describe('AdminBoostsReviewPage', () => {
  beforeEach(() => {
    mockAllowed = true;
    mockSuperuser = false;
    mockNavigate.mockReset();
    mockClient.get.mockReset().mockResolvedValue({ data: { success: true, data: queue, meta_client: 'stub' } });
    mockClient.post.mockReset().mockResolvedValue({ data: { success: true } });
  });

  it('loads the queue once and shows statuses, amounts and the Meta client', async () => {
    renderPage();
    expect(await screen.findByText('Aftermath Shop')).toBeTruthy();
    expect(mockClient.get).toHaveBeenCalledTimes(1);
    expect(mockClient.get).toHaveBeenCalledWith('/admin/business-boosts/queue');
    expect(screen.getByTestId('meta-client').textContent).toContain('test mode');
    const card = screen.getByTestId('admin-boost-r1');
    expect(within(card).getAllByText(/27\.60\sCAD/).length).toBeGreaterThan(0);
    expect(within(card).getByRole('button', { name: 'Approve' })).toBeTruthy();
    expect(within(card).getByRole('button', { name: 'Reject' })).toBeTruthy();
    expect(within(screen.getByTestId('admin-boost-s1')).getByRole('button', { name: 'Activate' })).toBeTruthy();
    expect(within(screen.getByTestId('admin-boost-s1')).getByText(/Catalog ok/)).toBeTruthy();
    expect(within(screen.getByTestId('admin-boost-m1')).queryByRole('button', { name: 'Activate' })).toBeNull();
    expect(within(screen.getByTestId('admin-boost-a1')).getByRole('button', { name: 'Pause' })).toBeTruthy();
  });

  it('filters by tab', async () => {
    renderPage();
    await screen.findByText('Aftermath Shop');
    fireEvent.click(screen.getByRole('tab', { name: 'Active (1)' }));
    expect(screen.queryByText('Aftermath Shop')).toBeNull();
    expect(screen.getByText('Live Store')).toBeTruthy();
  });

  it('approves with optional notes and reloads the queue', async () => {
    renderPage();
    await screen.findByText('Aftermath Shop');
    fireEvent.click(within(screen.getByTestId('admin-boost-r1')).getByRole('button', { name: 'Approve' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/starts it automatically once Meta review passes/)).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText('Ops notes (optional)'), { target: { value: 'Looks good' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(mockClient.post).toHaveBeenCalledWith('/admin/business-boosts/r1/approve', { notes: 'Looks good' }));
    await waitFor(() => expect(mockClient.get).toHaveBeenCalledTimes(2));
  });

  it('requires a reason of at least 3 characters to reject', async () => {
    renderPage();
    await screen.findByText('Aftermath Shop');
    fireEvent.click(within(screen.getByTestId('admin-boost-r1')).getByRole('button', { name: 'Reject' }));
    const dialog = await screen.findByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: 'Reject' }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText(/Reason/), { target: { value: 'Bad photo' } });
    expect(confirm.disabled).toBe(false);
    fireEvent.click(confirm);
    await waitFor(() => expect(mockClient.post).toHaveBeenCalledWith('/admin/business-boosts/r1/reject', { reason: 'Bad photo' }));
  });

  it('warns about real spend before activating, and pauses an active boost', async () => {
    renderPage();
    await screen.findByText('Blasong');
    fireEvent.click(within(screen.getByTestId('admin-boost-s1')).getByRole('button', { name: 'Activate' }));
    let dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/starts real ad spend/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Activate' }));
    await waitFor(() => expect(mockClient.post).toHaveBeenCalledWith('/admin/business-boosts/s1/activate', {}));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    fireEvent.click(within(screen.getByTestId('admin-boost-a1')).getByRole('button', { name: 'Pause' }));
    dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Pause' }));
    await waitFor(() => expect(mockClient.post).toHaveBeenCalledWith('/admin/business-boosts/a1/pause', {}));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    fireEvent.click(within(screen.getByTestId('admin-boost-p1')).getByRole('button', { name: 'Resume' }));
    dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Resume' }));
    await waitFor(() => expect(mockClient.post).toHaveBeenCalledWith('/admin/business-boosts/p1/resume', {}));
  });

  it('filters paused boosts and loads completed boosts on demand', async () => {
    mockClient.get.mockImplementation(async (url: string) =>
      url === '/admin/business-boosts/queue?status=completed'
        ? {
            data: {
              success: true,
              data: [{ ...base, id: 'c1', status: 'completed', business: { name: 'Finished Store' }, meta_spend_to_date_cad: 23 }],
              meta_client: 'stub',
            },
          }
        : { data: { success: true, data: queue, meta_client: 'stub' } }
    );
    renderPage();
    await screen.findByText('Aftermath Shop');
    // Completed boosts are not fetched until the Completed tab is selected.
    expect(mockClient.get).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('tab', { name: 'Paused (1)' }));
    expect(screen.getByText('Paused Store')).toBeTruthy();
    expect(screen.queryByText('Live Store')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'Completed' }));
    expect(await screen.findByText('Finished Store')).toBeTruthy();
    expect(mockClient.get).toHaveBeenCalledWith('/admin/business-boosts/queue?status=completed');
  });

  it('shows View stats links to superusers for submitted, live, paused, and completed boosts', async () => {
    mockSuperuser = true;
    renderPage();
    await screen.findByText('Aftermath Shop');
    expect(within(screen.getByTestId('admin-boost-r1')).queryByTestId('admin-boost-stats-r1')).toBeNull();
    const link = within(screen.getByTestId('admin-boost-a1')).getByTestId('admin-boost-stats-a1') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/business/boosts/a1?businessId=b');
    expect(within(screen.getByTestId('admin-boost-p1')).getByTestId('admin-boost-stats-p1').getAttribute('href')).toBe(
      '/business/boosts/p1?businessId=b'
    );
  });

  it('shows the backend error inside the dialog', async () => {
    mockClient.post.mockRejectedValueOnce({ response: { data: { message: 'Boost is submitted, not in review' } } });
    renderPage();
    await screen.findByText('Aftermath Shop');
    fireEvent.click(within(screen.getByTestId('admin-boost-r1')).getByRole('button', { name: 'Approve' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Approve' }));
    expect(await within(dialog).findByText('Boost is submitted, not in review')).toBeTruthy();
  });

  it('does not load anything without MANAGE_BUSINESSES', async () => {
    mockAllowed = false;
    renderPage();
    expect(
      await screen.findByText('You don’t have access to this page')
    ).toBeTruthy();
    expect(mockClient.get).not.toHaveBeenCalled();
  });

  describe('Boost a business (superuser)', () => {
    it('hides the button from admins who are not superusers', async () => {
      renderPage();
      await screen.findByText('Aftermath Shop');
      expect(screen.queryByTestId('admin-boost-business')).toBeNull();
    });

    it('lets a superuser pick a business and opens its boosts', async () => {
      mockSuperuser = true;
      mockClient.get.mockImplementation(async (url: string) =>
        url.startsWith('/admin/businesses')
          ? { data: { success: true, items: [{ id: 'biz-9', name: 'Blasong' }] } }
          : { data: { success: true, data: queue, meta_client: 'stub' } }
      );
      renderPage();
      await screen.findByText('Aftermath Shop');
      // The picker loads businesses only once it is opened.
      expect(mockClient.get.mock.calls.some(([u]) => String(u).startsWith('/admin/businesses'))).toBe(false);
      fireEvent.click(screen.getByTestId('admin-boost-business'));
      const dialog = await screen.findByTestId('boost-business-picker');
      const row = await within(dialog).findByTestId('boost-business-biz-9');
      expect(mockClient.get).toHaveBeenCalledWith('/admin/businesses?page=1&limit=50');
      fireEvent.click(row);
      expect(mockNavigate).toHaveBeenCalledWith('/business/boosts?businessId=biz-9');
    });
  });
});
