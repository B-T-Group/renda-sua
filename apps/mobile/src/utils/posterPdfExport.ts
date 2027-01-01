import * as WebBrowser from 'expo-web-browser';

export interface StorePosterPdfInput {
  locationName: string;
  storeUrl: string;
  posterUrl: string;
  customLabel?: string;
  scanToLabel?: string;
  howLabel?: string;
  getAppLabel?: string;
  noAppLabel?: string;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function loadExpoPrint(): any | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require('expo-print');
  } catch {
    return null;
  }
}

export function loadExpoSharing(): any | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require('expo-sharing');
  } catch {
    return null;
  }
}

export function buildStorePosterHtml(input: StorePosterPdfInput): string {
  const name = escapeHtml(input.locationName || 'Rendasua');
  const label = input.customLabel ? escapeHtml(input.customLabel) : '';
  const scanTo = escapeHtml(input.scanToLabel || 'Scan to order from');
  const how = escapeHtml(
    input.howLabel || 'Open your phone’s camera and point it at the code.'
  );
  const getApp = escapeHtml(input.getAppLabel || 'Get the Rendasua app');
  const noApp = escapeHtml(
    input.noAppLabel || 'No app yet? The code takes you to our store page.'
  );
  const qrImgUrl = `https://api.qrserver.com/v1/create-qr-code/?size=480x480&margin=16&data=${encodeURIComponent(
    input.storeUrl
  )}`;

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  @page { size: 4in 6in; margin: 0; }
  html, body { margin: 0; padding: 0; width: 4in; height: 6in; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0F172A; background: #FFFFFF; }
  .poster { display: flex; flex-direction: column; width: 4in; height: 6in; box-sizing: border-box; }
  .gold { height: 0.14in; background: #F5B91E; }
  .body { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: space-between; padding: 0.32in 0.28in 0.22in; text-align: center; }
  .brand { font-size: 16pt; font-weight: 800; color: #0A4FB5; letter-spacing: -0.02em; }
  .scan { font-size: 10pt; color: #475569; margin-top: 6pt; }
  .name { font-size: 20pt; font-weight: 800; color: #0F172A; margin-top: 4pt; line-height: 1.15; }
  .qr-ring { background: #FBEFD0; padding: 10pt; border-radius: 14pt; margin: 10pt 0; }
  .qr-frame { background: #FFFFFF; padding: 8pt; border-radius: 10pt; }
  .qr-frame img { width: 2.2in; height: 2.2in; display: block; }
  .how { font-size: 9.5pt; color: #334155; }
  .label { font-size: 16pt; font-weight: 800; color: #0A4FB5; margin-top: 6pt; }
  .footer { background: #0A4FB5; color: #FFFFFF; text-align: center; padding: 0.18in 0.2in; }
  .footer-title { font-size: 10pt; font-weight: 700; }
  .footer-sub { font-size: 8pt; opacity: 0.9; margin-top: 2pt; }
  .footer-url { font-size: 8.5pt; font-weight: 600; color: #F5B91E; margin-top: 3pt; }
</style>
</head>
<body>
  <div class="poster">
    <div class="gold"></div>
    <div class="body">
      <div>
        <div class="brand">Rendasua</div>
        <div class="scan">${scanTo}</div>
        <div class="name">${name}</div>
      </div>
      <div class="qr-ring">
        <div class="qr-frame">
          <img src="${qrImgUrl}" alt="QR Code" />
        </div>
      </div>
      <div>
        <div class="how">${how}</div>
        ${label ? `<div class="label">${label}</div>` : ''}
      </div>
    </div>
    <div class="footer">
      <div class="footer-title">${getApp}</div>
      <div class="footer-sub">${noApp}</div>
      <div class="footer-url">https://www.rendasua.com</div>
    </div>
  </div>
</body>
</html>`;
}

export async function printStorePosterNative(
  input: StorePosterPdfInput,
  deps?: { printModule?: any; openBrowser?: (url: string) => Promise<unknown> }
): Promise<'printed' | 'browser_fallback'> {
  const Print = deps && 'printModule' in deps ? deps.printModule : loadExpoPrint();
  if (Print?.printAsync) {
    try {
      const html = buildStorePosterHtml(input);
      await Print.printAsync({ html });
      return 'printed';
    } catch {
      // Native expo-print unavailable (pre-1.2.0 binary or test env): fall back to browser
    }
  }
  const open = deps?.openBrowser ?? WebBrowser.openBrowserAsync;
  await open(input.posterUrl);
  return 'browser_fallback';
}

export async function saveAndShareStorePosterPdf(
  input: StorePosterPdfInput,
  deps?: {
    printModule?: any;
    sharingModule?: any;
    openBrowser?: (url: string) => Promise<unknown>;
  }
): Promise<{ status: 'shared' | 'saved' | 'browser_fallback'; uri?: string }> {
  const Print = deps && 'printModule' in deps ? deps.printModule : loadExpoPrint();
  const Sharing = deps && 'sharingModule' in deps ? deps.sharingModule : loadExpoSharing();

  if (Print?.printToFileAsync) {
    try {
      const html = buildStorePosterHtml(input);
      const file = await Print.printToFileAsync({ html });
      const uri = file?.uri;
      if (uri && Sharing?.isAvailableAsync && (await Sharing.isAvailableAsync())) {
        await Sharing.shareAsync(uri, {
          mimeType: 'application/pdf',
          dialogTitle: input.locationName || 'Store Poster PDF',
          UTI: 'com.adobe.pdf',
        });
        return { status: 'shared', uri };
      }
      return { status: 'saved', uri };
    } catch {
      // Native expo-print/expo-sharing unavailable: fall back to browser
    }
  }

  const open = deps?.openBrowser ?? WebBrowser.openBrowserAsync;
  await open(input.posterUrl);
  return { status: 'browser_fallback' };
}

