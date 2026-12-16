import { HttpException, HttpStatus } from '@nestjs/common';

/**
 * Maximum length of a product (item) title.
 *
 * 80 matches the longest title buyers can read on a catalog card without
 * clipping and mirrors the limit used by other marketplaces (eBay), while
 * still fitting every real title on DEV except two (see
 * docs/platform-capabilities.md). The web and mobile title inputs carry the
 * same number (`PRODUCT_TITLE_MAX_LENGTH`) so keep the three in step.
 *
 * Only NEW titles and CHANGED titles are checked: an existing title that is
 * already longer keeps working, and is never rewritten in bulk.
 */
export const PRODUCT_TITLE_MAX_LENGTH = 80;

export const PRODUCT_TITLE_TOO_LONG_ERROR = 'ITEM_TITLE_TOO_LONG';

export function isProductTitleTooLong(
  title: unknown,
  max: number = PRODUCT_TITLE_MAX_LENGTH
): boolean {
  return typeof title === 'string' && title.trim().length > max;
}

/** 400 raised when a seller (or an API caller) sets a title over the limit. */
export function productTitleTooLongException(
  title: string,
  max: number = PRODUCT_TITLE_MAX_LENGTH
): HttpException {
  const length = title.trim().length;
  return new HttpException(
    {
      success: false,
      error: PRODUCT_TITLE_TOO_LONG_ERROR,
      message: `Title is too long: ${length} characters (maximum ${max}). Shorten the title.`,
      max_length: max,
      length,
    },
    HttpStatus.BAD_REQUEST
  );
}

/** Throws {@link productTitleTooLongException} when `title` is a string over the limit. */
export function assertProductTitleLength(
  title: unknown,
  max: number = PRODUCT_TITLE_MAX_LENGTH
): void {
  if (isProductTitleTooLong(title, max)) {
    throw productTitleTooLongException(title as string, max);
  }
}

const TRAILING_JUNK = /[\s,;:\-–—/&+(|]+$/;

/**
 * Shortens a title to at most `max` characters at a word boundary, for text we
 * generate or import ourselves (AI output, store imports, drafts), where
 * rejecting would just lose the title. Never adds an ellipsis, never leaves a
 * dangling separator or an unclosed bracket, and returns short titles
 * untouched (only trimmed).
 */
export function shortenProductTitle(
  title: string,
  max: number = PRODUCT_TITLE_MAX_LENGTH
): string {
  const trimmed = title.replace(/\s+/g, ' ').trim();
  if (trimmed.length <= max) return trimmed;
  let cut = trimmed.slice(0, max);
  // Cutting exactly before a space keeps every word whole.
  if (!/\s/.test(trimmed.charAt(max))) {
    const lastSpace = cut.lastIndexOf(' ');
    // A single huge token (no usable space) is hard-cut instead.
    if (lastSpace >= Math.floor(max / 2)) cut = cut.slice(0, lastSpace);
  }
  const openParen = cut.lastIndexOf('(');
  if (openParen > 0 && openParen > cut.lastIndexOf(')')) {
    cut = cut.slice(0, openParen);
  }
  const cleaned = cut.replace(TRAILING_JUNK, '');
  return cleaned || cut.trim();
}
