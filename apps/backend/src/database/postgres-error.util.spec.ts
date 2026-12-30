import {
  DEFAULT_PG_RETRY_ATTEMPTS,
  isTransientPostgresConnectError,
  queryPostgresWithRetry,
} from './postgres-error.util';

describe('isTransientPostgresConnectError', () => {
  it('matches pg Client connectionTimeoutMillis', () => {
    expect(
      isTransientPostgresConnectError(
        new Error('Connection terminated due to connection timeout')
      )
    ).toBe(true);
  });

  it('matches pg-pool wait timeout', () => {
    expect(
      isTransientPostgresConnectError(
        new Error('timeout exceeded when trying to connect')
      )
    ).toBe(true);
  });

  it('matches Node connect() failures', () => {
    const timedOut = Object.assign(new Error('connect ETIMEDOUT 10.0.0.1:5432'), {
      code: 'ETIMEDOUT',
    });
    const refused = Object.assign(new Error('connect ECONNREFUSED 10.0.0.1:5432'), {
      code: 'ECONNREFUSED',
    });
    expect(isTransientPostgresConnectError(timedOut)).toBe(true);
    expect(isTransientPostgresConnectError(refused)).toBe(true);
  });

  it('matches a timeout whose cause is the socket end', () => {
    const error = new Error('Connection terminated due to connection timeout');
    (error as { cause?: Error }).cause = new Error(
      'Connection terminated unexpectedly'
    );
    expect(isTransientPostgresConnectError(error)).toBe(true);
  });

  it('does not retry mid-query drops or SQL errors', () => {
    expect(
      isTransientPostgresConnectError(
        new Error('Connection terminated unexpectedly')
      )
    ).toBe(false);
    expect(
      isTransientPostgresConnectError(new Error('connection reset'))
    ).toBe(false);
    expect(
      isTransientPostgresConnectError(
        new Error('column "state_code" does not exist')
      )
    ).toBe(false);
    expect(isTransientPostgresConnectError(null)).toBe(false);
  });
});

describe('queryPostgresWithRetry', () => {
  it('retries a connect timeout then returns the next result', async () => {
    const request = jest
      .fn()
      .mockRejectedValueOnce(
        new Error('Connection terminated due to connection timeout')
      )
      .mockResolvedValueOnce([{ id: 1 }]);
    const warn = jest.fn();

    await expect(
      queryPostgresWithRetry(request, { warn }, { delayMs: 0 })
    ).resolves.toEqual([{ id: 1 }]);
    expect(request).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('does not retry a SQL error', async () => {
    const request = jest
      .fn()
      .mockRejectedValue(new Error('column "state_code" does not exist'));

    await expect(
      queryPostgresWithRetry(request, undefined, { delayMs: 0 })
    ).rejects.toThrow('column "state_code" does not exist');
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('rethrows after the last connect-timeout attempt', async () => {
    const request = jest
      .fn()
      .mockRejectedValue(
        new Error('Connection terminated due to connection timeout')
      );

    await expect(
      queryPostgresWithRetry(request, undefined, { delayMs: 0 })
    ).rejects.toThrow('Connection terminated due to connection timeout');
    expect(request).toHaveBeenCalledTimes(DEFAULT_PG_RETRY_ATTEMPTS);
  });
});
