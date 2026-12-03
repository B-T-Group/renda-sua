import { ThemeProvider, createTheme } from '@mui/material/styles';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { I18nextProvider } from 'react-i18next';
import i18n from '../../i18n';
import { ProductReelEntry } from './ProductReelEntry';

const mockGet = jest.fn();
const mockPost = jest.fn();
let mockFlags: { reels_enabled: boolean } = { reels_enabled: true };

jest.mock('../../hooks/useApiClient', () => {
  const client = {
    get: (...a: unknown[]) => mockGet(...a),
    post: (...a: unknown[]) => mockPost(...a),
  };
  return { useApiClient: () => client };
});
jest.mock('../../hooks/useClientFlags', () => ({
  useClientFlags: () => ({ flags: mockFlags }),
}));

const reel = {
  id: 'r1',
  caption: 'Fresh from the market',
  video_url: 'https://cdn.example/r1.mp4',
  thumbnail_url: 'https://cdn.example/r1.jpg',
  duration_ms: 8000,
  width: 720,
  height: 1280,
  business: { id: 'b1', name: 'Acme' },
};

function renderEntry() {
  render(
    <ThemeProvider theme={createTheme()}>
      <I18nextProvider i18n={i18n}>
        <ProductReelEntry inventoryItemId="inv-1" productName="Soap bar" />
      </I18nextProvider>
    </ThemeProvider>
  );
}

describe('ProductReelEntry', () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockPost.mockReset();
    mockPost.mockResolvedValue({});
    mockFlags = { reels_enabled: true };
  });

  it('shows nothing when the product has no live reel', async () => {
    mockGet.mockResolvedValue({ data: { success: true, data: { reel: null } } });
    renderEntry();
    await waitFor(() => expect(mockGet).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: /watch reel/i })).toBeNull();
  });

  it('shows nothing and does not call the API when reels are off', () => {
    mockFlags = { reels_enabled: false };
    renderEntry();
    expect(mockGet).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /watch reel/i })).toBeNull();
  });

  it('shows nothing when the request fails', async () => {
    mockGet.mockRejectedValue(new Error('boom'));
    renderEntry();
    await waitFor(() => expect(mockGet).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: /watch reel/i })).toBeNull();
  });

  it('offers the reel and opens the player', async () => {
    mockGet.mockResolvedValue({ data: { success: true, data: { reel } } });
    renderEntry();
    expect(mockGet).toHaveBeenCalledWith('/reels/product/inv-1');
    fireEvent.click(await screen.findByRole('button', { name: /watch reel/i }));
    const video = await screen.findByLabelText('Soap bar');
    expect(video.getAttribute('src')).toBe(reel.video_url);
    expect(screen.getByText('Fresh from the market')).toBeTruthy();
  });
});
