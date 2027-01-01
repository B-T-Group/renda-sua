import { renderHook, waitFor } from '@testing-library/react';
import axios, { AxiosAdapter, AxiosError, InternalAxiosRequestConfig } from 'axios';
import { useApiClient } from './useApiClient';
import { useItemAppealsCount } from './useItemAppealsAdmin';

const mockLogout = jest.fn();
const mockRefresh = jest.fn();
const mockSession = {
  isAuthenticated: true,
  getAccessToken: async () => 'original-token',
  logout: mockLogout,
};
const mockRefreshContext = {
  getValidToken: async () => 'original-token',
  refreshToken: mockRefresh,
};

jest.mock('../contexts/SessionAuthContext', () => ({
  useSessionAuth: () => mockSession,
}));
jest.mock('../contexts/TokenRefreshContext', () => ({
  useTokenRefresh: () => mockRefreshContext,
}));
jest.mock('../contexts/LoadingContext', () => ({
  useLoading: () => null,
}));

type Reply = { status: number; message?: string };

describe('web API client authorization errors', () => {
  const originalAdapter = axios.defaults.adapter;
  let replies: Reply[];
  let requests: InternalAxiosRequestConfig[];

  beforeEach(() => {
    jest.clearAllMocks();
    mockRefresh.mockResolvedValue('refreshed-token');
    replies = [];
    requests = [];
    const adapter: AxiosAdapter = async (config) => {
      requests.push(config);
      const reply = replies.shift() ?? { status: 200 };
      const response = {
        data:
          reply.status === 200
            ? { success: true, data: { pending: 2, breached: 0 } }
            : { statusCode: reply.status, message: reply.message },
        status: reply.status,
        statusText: String(reply.status),
        headers: {},
        config,
      };
      if (reply.status >= 400) {
        throw new AxiosError(
          'Request failed',
          String(reply.status),
          config,
          undefined,
          response
        );
      }
      return response;
    };
    axios.defaults.adapter = adapter;
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    axios.defaults.adapter = originalAdapter;
    jest.restoreAllMocks();
  });

  it.each([
    [403, 'Access denied. Required privileges missing.'],
    [403, 'Access denied. Admin privileges required.'],
    [401, 'Access denied. Required privileges missing.'],
    [401, 'Access denied. Admin privileges required.'],
    [400, 'Persona is not enabled for this account'],
    [403, 'Persona is not enabled for this account'],
  ])('keeps the session on %s %s', async (status, message) => {
    replies = [{ status: status as number, message: message as string }];
    const { result } = renderHook(() => useApiClient());
    await expect(
      result.current.get('/admin/item-appeals/count')
    ).rejects.toMatchObject({ response: { status } });
    expect(requests).toHaveLength(1);
    expect(mockRefresh).not.toHaveBeenCalled();
    expect(mockLogout).not.toHaveBeenCalled();
  });

  it('signs out when the session is still unauthorized after one refresh', async () => {
    replies = [
      { status: 401, message: 'Invalid or expired token' },
      { status: 401, message: 'Invalid or expired token' },
    ];
    const { result } = renderHook(() => useApiClient());
    await expect(result.current.get('/accounts')).rejects.toMatchObject({
      response: { status: 401 },
    });
    expect(requests).toHaveLength(2);
    expect(mockRefresh).toHaveBeenCalledTimes(1);
    expect(mockLogout).toHaveBeenCalledWith({ reason: 'expired' });
  });

  it('recovers an expired token with one refresh', async () => {
    replies = [
      { status: 401, message: 'Invalid or expired token' },
      { status: 200 },
    ];
    const { result } = renderHook(() => useApiClient());
    await expect(result.current.get('/accounts')).resolves.toMatchObject({
      status: 200,
    });
    expect(mockRefresh).toHaveBeenCalledTimes(1);
    expect(mockLogout).not.toHaveBeenCalled();
  });

  it('signs out when refreshing fails', async () => {
    replies = [{ status: 401, message: 'Invalid or expired token' }];
    mockRefresh.mockRejectedValue(new Error('refresh failed'));
    const { result } = renderHook(() => useApiClient());
    await expect(result.current.get('/accounts')).rejects.toThrow(
      'refresh failed'
    );
    expect(mockLogout).toHaveBeenCalledWith({ reason: 'expired' });
  });

  it.each([401, 403])(
    'keeps the session when a refreshed token still has no persona (%s)',
    async (status) => {
      const message = 'Missing or invalid x-hasura-default-role in JWT';
      replies = [
        { status, message },
        { status, message },
      ];
      const { result } = renderHook(() => useApiClient());
      await expect(result.current.get('/accounts')).rejects.toMatchObject({
        response: { status },
      });
      expect(requests).toHaveLength(2);
      expect(mockRefresh).toHaveBeenCalledTimes(1);
      expect(mockLogout).not.toHaveBeenCalled();
    }
  );

  it('does not request admin appeal counts when disabled', async () => {
    const { result } = renderHook(() => useItemAppealsCount(false));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(requests).toHaveLength(0);
    expect(result.current).toBeNull();
  });

  it('requests admin appeal counts when enabled', async () => {
    const { result, unmount } = renderHook(() => useItemAppealsCount(true));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(requests.map((r) => r.url)).toEqual(['/admin/item-appeals/count']);
    await waitFor(() =>
      expect(result.current).toEqual({ pending: 2, breached: 0 })
    );
    unmount();
  });
});
