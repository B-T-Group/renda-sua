import {
  classifyFailureMessage,
  classifyVideoGenerationFailure,
  isBillingOrQuotaFailure,
  toClientReelFailureCategory,
} from './reel-ai-failure-category.util';

describe('classifyFailureMessage', () => {
  it('treats Gemini prepaid billing errors as quota', () => {
    expect(
      classifyFailureMessage(
        'Your prepayment credits are depleted. Please go to AI Studio at https://ai.studio/projects to manage your project and billing.'
      )
    ).toBe('QUOTA_EXCEEDED');
  });

  it('treats resource exhausted as quota', () => {
    expect(classifyFailureMessage('resource_exhausted: quota')).toBe(
      'QUOTA_EXCEEDED'
    );
  });

  it('treats safety/policy text as an invalid request', () => {
    expect(classifyFailureMessage('safety filter blocked the prompt')).toBe(
      'INVALID_REQUEST'
    );
  });
});

describe('classifyVideoGenerationFailure', () => {
  it('upgrades an uncategorized prepaid message to quota', () => {
    expect(
      classifyVideoGenerationFailure({
        category: 'UNKNOWN_PROVIDER_ERROR',
        message: 'Your prepayment credits are depleted.',
      })
    ).toBe('QUOTA_EXCEEDED');
  });

  it('upgrades a 403-style authentication category when the message is billing', () => {
    expect(
      classifyVideoGenerationFailure({
        category: 'AUTHENTICATION_ERROR',
        message: 'Your prepayment credits are depleted.',
      })
    ).toBe('QUOTA_EXCEEDED');
  });

  it('keeps an explicit quota category', () => {
    expect(
      classifyVideoGenerationFailure({
        category: 'QUOTA_EXCEEDED',
        message: 'nope',
      })
    ).toBe('QUOTA_EXCEEDED');
  });

  it('maps client categories', () => {
    expect(toClientReelFailureCategory('QUOTA_EXCEEDED')).toBe(
      'provider_quota'
    );
    expect(toClientReelFailureCategory('TIMEOUT')).toBe('provider_unavailable');
    expect(toClientReelFailureCategory('INVALID_REQUEST')).toBe(
      'content_rejected'
    );
    expect(toClientReelFailureCategory('UNKNOWN_PROVIDER_ERROR')).toBe('other');
  });

  it('flags billing/quota for admin alerts', () => {
    expect(isBillingOrQuotaFailure('QUOTA_EXCEEDED')).toBe(true);
    expect(isBillingOrQuotaFailure('RATE_LIMITED')).toBe(false);
  });
});
