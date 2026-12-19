import { describe, expect, it } from 'vitest';
import { isAllowedMetaPreviewNavigation, isSafeMetaPreviewUrl } from './metaAdPreview';

describe('isSafeMetaPreviewUrl', () => {
  it('accepts https URLs on facebook.com and its subdomains', () => {
    expect(isSafeMetaPreviewUrl('https://business.facebook.com/ads/api/preview_iframe.php?d=abc&t=xyz')).toBe(true);
    expect(isSafeMetaPreviewUrl('https://www.facebook.com/ads/preview')).toBe(true);
    expect(isSafeMetaPreviewUrl('https://facebook.com/ads/preview')).toBe(true);
  });

  it('rejects non-https URLs, look-alike hosts and empty values', () => {
    for (const bad of [
      'http://business.facebook.com/ads/preview',
      'https://evil.example.com/preview',
      'https://facebook.com.evil.example/preview',
      'https://notfacebook.com/preview',
      'https://business.facebook.com@evil.example.com/preview',
      'javascript:alert(1)',
      'not a url',
      '',
      null,
      undefined,
    ]) {
      expect(isSafeMetaPreviewUrl(bad)).toBe(false);
    }
  });
});

describe('isAllowedMetaPreviewNavigation', () => {
  it('allows Meta pages, Meta CDN assets and about:blank only', () => {
    expect(isAllowedMetaPreviewNavigation('https://business.facebook.com/ads/api/preview_iframe.php')).toBe(true);
    expect(isAllowedMetaPreviewNavigation('https://scontent.xx.fbcdn.net/v/img.jpg')).toBe(true);
    expect(isAllowedMetaPreviewNavigation('about:blank')).toBe(true);
    for (const bad of ['https://apps.apple.com/app/x', 'https://fbcdn.net.evil.example/x', 'itms-apps://x', 'http://www.facebook.com/']) {
      expect(isAllowedMetaPreviewNavigation(bad)).toBe(false);
    }
  });
});
