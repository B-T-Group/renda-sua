import { render, screen } from '@testing-library/react';
import React from 'react';
import PlatformFeaturesSection from './PlatformFeaturesSection';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, fallback?: string) =>
      typeof fallback === 'string' ? fallback : _key,
  }),
}));

describe('PlatformFeaturesSection', () => {
  const originalObserver = window.IntersectionObserver;

  beforeAll(() => {
    window.IntersectionObserver = class {
      readonly root = null;
      readonly rootMargin = '';
      readonly thresholds = [];
      observe = jest.fn();
      unobserve = jest.fn();
      disconnect = jest.fn();
      takeRecords() { return []; }
    } as unknown as typeof IntersectionObserver;
  });

  afterAll(() => {
    window.IntersectionObserver = originalObserver;
  });
  it('renders the platform features and tracking illustration', () => {
    const { container } = render(<PlatformFeaturesSection />);

    expect(screen.getByText('A platform packed with power')).toBeTruthy();
    expect(screen.getByText('Real-time delivery tracking')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Confirm receipt' })).toBeTruthy();
    expect(container.querySelector('svg[viewBox="0 0 240 120"] circle')).toBeTruthy();
  });
});
