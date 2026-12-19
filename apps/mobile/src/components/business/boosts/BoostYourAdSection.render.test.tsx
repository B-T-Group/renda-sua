import React from 'react';
import { Linking } from 'react-native';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderWithProviders } from '../../../__tests__/test-utils';
import { ThemeProvider } from '../../../contexts/ThemeContext';
import i18n from '../../../i18n';
import { BoostYourAdSection } from './BoostParts';
import { boostHasMetaAd, boostShowsAd, boostStage } from '../../../utils/businessBoosts';

const wrap = (ui: React.ReactElement) => renderWithProviders(<ThemeProvider>{ui}</ThemeProvider>);
const PRODUCTS = [
  { inventory_id: 'i1', name: 'Poulet DG', image_url: 'https://cdn.example.com/1.jpg' },
  { inventory_id: 'i2', name: 'Jus de bissap', image_url: 'https://cdn.example.com/2.jpg' },
];

describe('BoostYourAdSection (mobile)', () => {
  let openURL: jest.SpyInstance;
  beforeEach(() => {
    openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never);
  });
  afterEach(() => {
    openURL.mockRestore();
    void i18n.changeLanguage('en');
  });

  it('shows "Your ad" with the preview and hint on live, paused, completed and refunded boosts', async () => {
    for (const status of ['active', 'paused', 'completed', 'refunded', 'draft']) {
      expect(boostShowsAd(boostStage(status))).toBe(true);
    }
    await wrap(<BoostYourAdSection products={PRODUCTS} businessName="Chez Awa" showMetaLink loadMetaPreview={jest.fn()} />);
    expect(screen.getByTestId('boost-your-ad')).toBeTruthy();
    expect(screen.getByText('Your ad')).toBeTruthy();
    expect(screen.getByTestId('boost-ad-preview')).toBeTruthy();
    expect(screen.getByText('Facebook and Instagram choose which of your products to show.')).toBeTruthy();
  });

  it('is hidden for cancelled boosts and when there are no products', async () => {
    expect(boostShowsAd(boostStage('cancelled'))).toBe(false);
    await wrap(<BoostYourAdSection products={[]} businessName="Chez Awa" showMetaLink loadMetaPreview={jest.fn()} />);
    expect(screen.queryByTestId('boost-your-ad')).toBeNull();
  });

  it('offers the Meta link only once the ad is on Meta', () => {
    for (const s of ['submitted', 'in_meta_review', 'active', 'paused', 'completed', 'refunded']) expect(boostHasMetaAd(boostStage(s))).toBe(true);
    for (const s of ['draft', 'pending_payment', 'paid', 'in_review', 'rejected', 'cancelled']) expect(boostHasMetaAd(boostStage(s))).toBe(false);
  });

  it('does not show the Meta button before the ad is on Meta, and never loads the link on mount', async () => {
    const load = jest.fn();
    await wrap(<BoostYourAdSection products={PRODUCTS} businessName="Chez Awa" showMetaLink={false} loadMetaPreview={load} />);
    expect(screen.queryByTestId('boost-meta-preview')).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it('loads the Meta preview only on tap and opens the https link', async () => {
    const load = jest.fn().mockResolvedValue({ available: true, preview_url: 'https://fb.me/abc123' });
    await wrap(<BoostYourAdSection products={PRODUCTS} businessName="Chez Awa" showMetaLink loadMetaPreview={load} />);
    expect(load).not.toHaveBeenCalled();
    fireEvent.press(screen.getByTestId('boost-meta-preview'));
    await waitFor(() => expect(openURL).toHaveBeenCalledWith('https://fb.me/abc123'));
    expect(load).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('boost-meta-preview-unavailable')).toBeNull();
  });

  it('shows a quiet note when the live preview is unavailable, not https, or the call fails', async () => {
    const cases = [
      jest.fn().mockResolvedValue({ available: false, preview_url: null }),
      jest.fn().mockResolvedValue({ available: true, preview_url: 'http://fb.me/abc' }),
      jest.fn().mockRejectedValue(new Error('timeout')),
    ];
    for (const load of cases) {
      const view = await wrap(<BoostYourAdSection products={PRODUCTS} businessName="Chez Awa" showMetaLink loadMetaPreview={load} />);
      fireEvent.press(screen.getByTestId('boost-meta-preview'));
      await waitFor(() => expect(screen.getByTestId('boost-meta-preview-unavailable')).toBeTruthy());
      expect(screen.getByText('Live preview isn’t available right now — see the preview above.')).toBeTruthy();
      await view.unmount();
    }
    expect(openURL).not.toHaveBeenCalled();
  });

  it('renders French copy with typographic apostrophes', async () => {
    await i18n.changeLanguage('fr');
    const load = jest.fn().mockResolvedValue({ available: false, preview_url: null });
    await wrap(<BoostYourAdSection products={PRODUCTS} businessName="Chez Awa" showMetaLink loadMetaPreview={load} />);
    expect(screen.getByText('Votre publicité')).toBeTruthy();
    expect(screen.getByText('Voir l’aperçu en direct sur Meta')).toBeTruthy();
    fireEvent.press(screen.getByTestId('boost-meta-preview'));
    await waitFor(() =>
      expect(screen.getByText('L’aperçu en direct n’est pas disponible pour le moment — consultez l’aperçu ci-dessus.')).toBeTruthy()
    );
  });
});
