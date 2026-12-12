import qrcodegen from './qrcodegen/qrcodegen';

/**
 * Store QR helpers. A store QR encodes the public store link from storeWebUrl()
 * (`https://rendasua.com/store/<business_location_id>`, dev.rendasua.com on DEV),
 * which the app already opens through universal / app links, and which falls back
 * to the web store page when the app is not installed.
 */

export interface StoreQrLocation {
  id: string;
  name: string;
  is_active: boolean;
  is_primary: boolean;
}

/** Square module matrix (true = dark) for `text`, medium error correction. */
export function qrMatrix(text: string): boolean[][] {
  const qr = qrcodegen.QrCode.encodeText(text, qrcodegen.QrCode.Ecc.MEDIUM);
  const rows: boolean[][] = [];
  for (let y = 0; y < qr.size; y++) {
    const row: boolean[] = [];
    for (let x = 0; x < qr.size; x++) row.push(qr.getModule(x, y));
    rows.push(row);
  }
  return rows;
}

/** One SVG path for the dark modules (horizontal runs merged), in module units. */
export function qrPath(matrix: boolean[][], margin = 0): string {
  let d = '';
  matrix.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      if (!row[x]) {
        x += 1;
        continue;
      }
      const start = x;
      while (x < row.length && row[x]) x += 1;
      d += `M${start + margin} ${y + margin}h${x - start}v1h-${x - start}z`;
    }
  });
  return d;
}

/** wa.me opens WhatsApp when installed and WhatsApp Web otherwise. */
export function whatsappShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/** Locations that get a QR: active ones, primary first, then by name. */
export function qrLocations<T extends StoreQrLocation>(locations: T[]): T[] {
  return locations
    .filter((l) => l.is_active)
    .sort((a, b) => {
      if (a.is_primary !== b.is_primary) return a.is_primary ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
}

/** Short display form of a link: no scheme, long ids cut with an ellipsis. */
export function shortStoreLink(url: string): string {
  const bare = url.replace(/^https?:\/\//, '');
  return bare.length > 34 ? `${bare.slice(0, 33)}…` : bare;
}
