import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import i18n from '../../../i18n';
import { BoostYourAdSection } from './BoostParts';
import { boostHasMetaAd, boostShowsAd, boostStage } from '../../../utils/businessBoosts';

const PRODUCTS = [
  { inventory_id: 'i1', name: 'Poulet DG', image_url: 'https://cdn.example.com/1.jpg' },
  { inventory_id: 'i2', name: 'Jus de bissap', image_url: 'https://cdn.example.com/2.jpg' },
];

describe('BoostYourAdSection (web)', () => {
  const tab = { opener: {}, location: { href: '' }, close: jest.fn() };
  let open: jest.SpyInstance;
  beforeEach(() => {
    tab.location.href = '';
    tab.close.mockClear();
    open = jest.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
  });
  afterEach(() => {
    open.mockRestore();
    void i18n.changeLanguage('en');
  });

  it('shows "Your ad" with the preview and hint for every stage except cancelled', () => {
    for (const s of ['draft', 'pending_payment', 'in_review', 'in_meta_review', 'active', 'paused', 'completed', 'refunded', 'rejected']) {
      expect(boostShowsAd(boostStage(s))).toBe(true);
    }
    expect(boostShowsAd(boostStage('cancelled'))).toBe(false);
    render(<BoostYourAdSection products={PRODUCTS} businessName="Chez Awa" showMetaLink loadMetaPreview={jest.fn()} />);
    expect(screen.getByTestId('boost-your-ad')).toBeInTheDocument();
    expect(screen.getByText('Your ad')).toBeInTheDocument();
    expect(screen.getByTestId('boost-ad-preview')).toBeInTheDocument();
    expect(screen.getByText('Facebook and Instagram choose which of your products to show.')).toBeInTheDocument();
  });

  it('hides the section when there are no products', () => {
    render(<BoostYourAdSection products={[]} businessName="Chez Awa" showMetaLink loadMetaPreview={jest.fn()} />);
    expect(screen.queryByTestId('boost-your-ad')).not.toBeInTheDocument();
  });

  it('offers the Meta link only once the ad is on Meta', () => {
    for (const s of ['submitted', 'in_meta_review', 'active', 'paused', 'completed', 'refunded']) expect(boostHasMetaAd(boostStage(s))).toBe(true);
    for (const s of ['draft', 'pending_payment', 'paid', 'in_review', 'rejected', 'cancelled']) expect(boostHasMetaAd(boostStage(s))).toBe(false);
    render(<BoostYourAdSection products={PRODUCTS} businessName="Chez Awa" showMetaLink={false} loadMetaPreview={jest.fn()} />);
    expect(screen.queryByTestId('boost-meta-preview')).not.toBeInTheDocument();
  });

  it('loads the Meta preview only on click and opens the https link in a new tab', async () => {
    const load = jest.fn().mockResolvedValue({ available: true, preview_url: 'https://fb.me/abc123' });
    render(<BoostYourAdSection products={PRODUCTS} businessName="Chez Awa" showMetaLink loadMetaPreview={load} />);
    expect(load).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('boost-meta-preview'));
    await waitFor(() => expect(tab.location.href).toBe('https://fb.me/abc123'));
    expect(open).toHaveBeenCalledWith('', '_blank');
    expect(tab.opener).toBeNull();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('shows a quiet note and closes the blank tab when unavailable or on error', async () => {
    for (const load of [
      jest.fn().mockResolvedValue({ available: false, preview_url: null }),
      jest.fn().mockResolvedValue({ available: true, preview_url: 'javascript:alert(1)' }),
      jest.fn().mockRejectedValue(new Error('timeout')),
    ]) {
      const view = render(<BoostYourAdSection products={PRODUCTS} businessName="Chez Awa" showMetaLink loadMetaPreview={load} />);
      fireEvent.click(screen.getByTestId('boost-meta-preview'));
      await waitFor(() => expect(screen.getByTestId('boost-meta-preview-unavailable')).toBeInTheDocument());
      view.unmount();
    }
    expect(tab.close).toHaveBeenCalledTimes(3);
    expect(tab.location.href).toBe('');
  });
});
