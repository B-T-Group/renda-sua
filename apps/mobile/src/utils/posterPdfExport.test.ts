import { describe, expect, it, vi } from 'vitest';

vi.mock('expo-web-browser', () => ({ openBrowserAsync: vi.fn().mockResolvedValue({}) }));

import {
  buildStorePosterHtml,
  printStorePosterNative,
  saveAndShareStorePosterPdf,
} from './posterPdfExport';

describe('posterPdfExport', () => {
  const sample = {
    locationName: 'Chez Maman',
    storeUrl: 'https://rendasua.com/store/chez-maman',
    posterUrl: 'https://rendasua.com/store-poster/loc-1',
    customLabel: 'Table 4',
  };

  it('builds 4x6 inch HTML with escaped store name and label', () => {
    const html = buildStorePosterHtml(sample);
    expect(html).toContain('size: 4in 6in');
    expect(html).toContain('Chez Maman');
    expect(html).toContain('Table 4');
  });

  it('prints via expo-print when available', async () => {
    const printAsync = vi.fn().mockResolvedValue(undefined);
    const res = await printStorePosterNative(sample, { printModule: { printAsync } });
    expect(res).toBe('printed');
    expect(printAsync).toHaveBeenCalledTimes(1);
  });

  it('saves PDF and shares via expo-sharing when available', async () => {
    const printToFileAsync = vi.fn().mockResolvedValue({ uri: 'file:///tmp/poster.pdf' });
    const isAvailableAsync = vi.fn().mockResolvedValue(true);
    const shareAsync = vi.fn().mockResolvedValue(undefined);
    const res = await saveAndShareStorePosterPdf(sample, {
      printModule: { printToFileAsync },
      sharingModule: { isAvailableAsync, shareAsync },
    });
    expect(res).toEqual({ status: 'shared', uri: 'file:///tmp/poster.pdf' });
    expect(shareAsync).toHaveBeenCalledWith(
      'file:///tmp/poster.pdf',
      expect.objectContaining({ mimeType: 'application/pdf' })
    );
  });
});
