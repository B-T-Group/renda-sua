/**
 * Store QR helpers. A store QR encodes the public store link
 * (`<origin>/store/<business_location_id>`), which opens the app when it is
 * installed (universal / app links) and the web store page otherwise.
 */

export interface StoreQrLocation {
  id: string;
  name: string;
  is_active: boolean;
  is_primary: boolean;
}

/** Public store link for a location, on the current web origin (dev or prod). */
export function storeLinkFor(origin: string, locationId: string): string {
  return `${origin.replace(/\/$/, '')}/store/${encodeURIComponent(locationId)}`;
}

/**
 * Printable poster page. Deliberately outside /store/* so the app's universal
 * links (/store/*) never capture it on a phone.
 */
export function storePosterPath(locationId: string): string {
  return `/store-poster/${encodeURIComponent(locationId)}`;
}

/**
 * True on the printable poster route (/store-poster/<locationId>). The poster is a
 * standalone print page, so the app shell hides its header, bottom navs, footer and
 * floating widgets there (they would otherwise overlap the QR on a phone).
 */
export function isStorePosterRoute(pathname: string): boolean {
  return /^\/store-poster\/[^/]+\/?$/.test(pathname);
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

/** File name for the downloaded QR image, e.g. "rendasua-bonapriso-store-qr.png". */
export function storeQrFileName(name: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `rendasua-${slug || 'store'}-qr.png`;
}
