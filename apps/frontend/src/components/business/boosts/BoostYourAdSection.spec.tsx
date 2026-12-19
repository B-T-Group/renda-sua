import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import i18n from '../../../i18n';
import en from '../../../../public/locales/en.json';
import fr from '../../../../public/locales/fr.json';
import { BoostYourAdSection } from './BoostParts';
import { boostHasMetaAd, boostShowsAd, boostStage } from '../../../utils/businessBoosts';

const PRODUCTS = [
  { inventory_id: 'i1', name: 'Poulet DG', image_url: 'https://cdn.example.com/1.jpg' },
  { inventory_id: 'i2', name: 'Jus de bissap', image_url: 'https://cdn.example.com/2.jpg' },
];

describe('BoostYourAdSection (web)', () => {
  beforeEach(async () => {
    // The app loads locales over HTTP; in jsdom, add the bundled files directly.
    if (!i18n.hasResourceBundle('en', 'translation')) {
      i18n.addResourceBundle('en', 'translation', en, true, true);
      i18n.addResourceBundle('fr', 'translation', fr, true, true);
    }
    if (i18n.language !== 'en') await i18n.changeLanguage('en');
  });
  let open: jest.SpyInstance;
  beforeEach(() => {
    open = jest.spyOn(window, 'open').mockReturnValue(null);
  });
  afterEach(() => {
    open.mockRestore();
    if (i18n.language !== 'en') void i18n.changeLanguage('en');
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

  it('loads the Meta preview only on click and shows the signed iframe in a dialog', async () => {
    const url = 'https://business.facebook.com/ads/api/preview_iframe.php?d=abc&t=xyz';
    const load = jest.fn().mockResolvedValue({ available: true, preview_url: url, width: 320, height: 580 });
    render(<BoostYourAdSection products={PRODUCTS} businessName="Chez Awa" showMetaLink loadMetaPreview={load} />);
    expect(load).not.toHaveBeenCalled();
    expect(screen.queryByTestId('boost-meta-preview-dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('boost-meta-preview'));
    const iframe = await screen.findByTestId('boost-meta-preview-iframe');
    expect(load).toHaveBeenCalledTimes(1);
    expect(iframe).toHaveAttribute('src', url);
    expect(iframe).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups');
    expect(iframe).toHaveAttribute('title', 'Live ad on Meta');
    expect(iframe).toHaveAttribute('width', '320');
    expect(iframe).toHaveAttribute('height', '580');
    expect(screen.getByTestId('boost-meta-preview-loading')).toBeInTheDocument();
    fireEvent.load(iframe);
    await waitFor(() => expect(screen.queryByTestId('boost-meta-preview-loading')).not.toBeInTheDocument());
    const fallback = screen.getByTestId('boost-meta-preview-new-tab');
    expect(fallback).toHaveAttribute('href', url);
    expect(fallback).toHaveAttribute('target', '_blank');
    expect(fallback.textContent).toContain('Open in new tab');
    expect(open).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('boost-meta-preview-close'));
    await waitFor(() => expect(screen.queryByTestId('boost-meta-preview-iframe')).not.toBeInTheDocument());
  });

  it('uses mobile-feed default sizes when Meta gives no width/height', async () => {
    const load = jest.fn().mockResolvedValue({ available: true, preview_url: 'https://www.facebook.com/ads/preview?x=1', width: null, height: null });
    render(<BoostYourAdSection products={PRODUCTS} businessName="Chez Awa" showMetaLink loadMetaPreview={load} />);
    fireEvent.click(screen.getByTestId('boost-meta-preview'));
    const iframe = await screen.findByTestId('boost-meta-preview-iframe');
    expect(iframe).toHaveAttribute('width', '360');
    expect(iframe).toHaveAttribute('height', '620');
  });

  it('shows a quiet note and no dialog when unavailable, not a Meta https link, or on error', async () => {
    for (const load of [
      jest.fn().mockResolvedValue({ available: false, preview_url: null }),
      jest.fn().mockResolvedValue({ available: true, preview_url: 'javascript:alert(1)' }),
      jest.fn().mockResolvedValue({ available: true, preview_url: 'https://evil.example.com/preview' }),
      jest.fn().mockResolvedValue({ available: true, preview_url: 'https://facebook.com.evil.example/preview' }),
      jest.fn().mockResolvedValue({ available: true, preview_url: 'http://business.facebook.com/ads/x' }),
      jest.fn().mockRejectedValue(new Error('timeout')),
    ]) {
      const view = render(<BoostYourAdSection products={PRODUCTS} businessName="Chez Awa" showMetaLink loadMetaPreview={load} />);
      fireEvent.click(screen.getByTestId('boost-meta-preview'));
      await waitFor(() => expect(screen.getByTestId('boost-meta-preview-unavailable')).toBeInTheDocument());
      expect(screen.queryByTestId('boost-meta-preview-iframe')).not.toBeInTheDocument();
      view.unmount();
    }
    expect(open).not.toHaveBeenCalled();
  });

  it('renders the French dialog copy', async () => {
    await i18n.changeLanguage('fr');
    const load = jest.fn().mockResolvedValue({ available: true, preview_url: 'https://business.facebook.com/ads/api/preview_iframe.php?d=abc' });
    render(<BoostYourAdSection products={PRODUCTS} businessName="Chez Awa" showMetaLink loadMetaPreview={load} />);
    expect(screen.getByText('Voir l’aperçu en direct sur Meta')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('boost-meta-preview'));
    expect(await screen.findByText('Publicité en direct sur Meta')).toBeInTheDocument();
    expect(screen.getByText('Ouvrir dans un nouvel onglet')).toBeInTheDocument();
    expect(screen.getByTestId('boost-meta-preview-close')).toHaveAttribute('aria-label', 'Fermer');
  });
});
