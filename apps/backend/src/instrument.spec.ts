import {
  isExpectedUnavailable,
  isExpectedUnavailableSentryEvent,
  sentryBeforeSend,
} from './instrument';

describe('isExpectedUnavailable', () => {
  it('drops remapped Hasura and Redis unavailable messages', () => {
    expect(
      isExpectedUnavailable(
        new Error('Temporarily unable to reach the data service')
      )
    ).toBe(true);
    expect(
      isExpectedUnavailable(new Error('Temporarily unable to load user profile'))
    ).toBe(true);
    expect(
      isExpectedUnavailable(
        new Error('Temporarily unable to complete this request')
      )
    ).toBe(true);
  });

  it('keeps unexpected application errors', () => {
    expect(isExpectedUnavailable(new Error('Internal server error'))).toBe(
      false
    );
    expect(isExpectedUnavailable(undefined)).toBe(false);
  });
});

describe('isExpectedUnavailableSentryEvent', () => {
  it('drops captureMessage extras that carry the remapped Hasura text', () => {
    expect(
      isExpectedUnavailableSentryEvent({
        message: 'catalog_index.sync_failed',
        extra: {
          error: 'Temporarily unable to reach the data service',
          failures: 1,
        },
      })
    ).toBe(true);
  });

  it('keeps catalog alerts that are not Hasura unavailability', () => {
    expect(
      isExpectedUnavailableSentryEvent({
        message: 'catalog_index.sync_failed',
        extra: { error: 'missing function', failures: 1 },
      })
    ).toBe(false);
  });
});

describe('sentryBeforeSend drops captureMessage Hasura blips', () => {
  it('returns null when extra.error is the remapped unavailable message', () => {
    expect(
      sentryBeforeSend(
        { message: 'catalog_index.sync_failed', extra: { error: 'Temporarily unable to reach the data service' } },
        {}
      )
    ).toBeNull();
  });
});
