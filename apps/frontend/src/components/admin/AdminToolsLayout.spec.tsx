import { render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import AdminToolsLayout from './AdminToolsLayout';

const mockGet = jest.fn();
const mockClient = { get: mockGet };
let mockProfile: Record<string, unknown> = {};

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, fallback?: string) => fallback ?? _key,
  }),
}));
jest.mock('../../contexts/UserProfileContext', () => ({
  useUserProfileContext: () => ({ profile: mockProfile }),
}));
jest.mock('../../hooks/useApiClient', () => ({
  useApiClient: () => mockClient,
}));
jest.mock('../../hooks/useDashboardAggregates', () => ({
  useDashboardAggregates: () => ({ aggregates: null }),
}));
jest.mock('../../hooks/useBusinessDashboardModules', () => ({
  useBusinessDashboardModules: () => ({
    adminModules: [],
    hasAdminAccess: !!mockProfile.is_superuser,
  }),
}));
jest.mock('./AdminToolsNav', () => () => <div>admin navigation</div>);
jest.mock('./AdminScopeChip', () => () => null);
jest.mock('../auth/NoPermission', () => ({
  __esModule: true,
  default: ({ message }: { message: string }) => <div>{message}</div>,
}));

describe('AdminToolsLayout', () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockGet.mockResolvedValue({
      data: { success: true, data: { pending: 0, breached: 0 } },
    });
  });

  it('shows no permission to a signed-in user without making an admin request', async () => {
    mockProfile = { id: 'client-1', permissions: [], roles: [] };
    render(
      <MemoryRouter>
        <AdminToolsLayout />
      </MemoryRouter>
    );
    expect(screen.getByText('You do not have access to admin tools.')).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mockGet).not.toHaveBeenCalled();
  });

  it('loads appeal counts for a user who can moderate items', async () => {
    mockProfile = { id: 'admin-1', is_superuser: true };
    render(
      <MemoryRouter>
        <AdminToolsLayout />
      </MemoryRouter>
    );
    await waitFor(() =>
      expect(mockGet).toHaveBeenCalledWith('/admin/item-appeals/count')
    );
  });
});
