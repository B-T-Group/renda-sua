import { HttpException, HttpStatus } from '@nestjs/common';

/** Parts of `GET /business-items/page-data` a client can ask for. */
export const PAGE_DATA_PARTS = ['items', 'locations', 'available_items'] as const;
export type PageDataPart = (typeof PAGE_DATA_PARTS)[number];

/** Default when `include` is omitted: everything, which is what web expects. */
export const ALL_PAGE_DATA_PARTS: ReadonlySet<PageDataPart> = new Set(PAGE_DATA_PARTS);

/**
 * Parses `?include=items,locations`. Omitted or blank means every part. Unknown
 * names are a 400 so a typo does not silently drop data.
 */
export function parsePageDataInclude(
  raw: string | string[] | undefined
): ReadonlySet<PageDataPart> {
  const text = Array.isArray(raw) ? raw.join(',') : raw;
  const tokens = (text ?? '')
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  if (tokens.length === 0) return ALL_PAGE_DATA_PARTS;
  const parts = new Set<PageDataPart>();
  for (const token of tokens) {
    if (!(PAGE_DATA_PARTS as readonly string[]).includes(token)) {
      throw new HttpException(
        {
          success: false,
          error: `Unknown include "${token}". Allowed: ${PAGE_DATA_PARTS.join(', ')}`,
        },
        HttpStatus.BAD_REQUEST
      );
    }
    parts.add(token as PageDataPart);
  }
  return parts;
}
