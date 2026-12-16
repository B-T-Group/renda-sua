/** Helpers for clickable URLs inside assistant chat messages. */

const BARE_URL_RE = /https?:\/\/[^\s<>"']+/gi;

const KNOWN_PATH_LABELS: Record<string, { key: string; fallback: string }> = {
  '/for-business': {
    key: 'assistant.link.forBusiness',
    fallback: 'For business',
  },
  '/become-a-delivery-agent': {
    key: 'assistant.link.becomeAgent',
    fallback: 'Become a delivery agent',
  },
  '/signup': { key: 'assistant.link.signup', fallback: 'Sign up' },
  '/cart': { key: 'assistant.link.cart', fallback: 'Cart' },
  '/shop': { key: 'assistant.link.shop', fallback: 'Shop' },
  '/rentals': { key: 'assistant.link.rentals', fallback: 'Rentals' },
  '/exports': { key: 'assistant.link.exports', fallback: 'Exports' },
  '/foods': { key: 'assistant.link.foods', fallback: 'Food' },
};

export type AssistantLinkTranslate = (
  key: string,
  fallback: string,
  options?: Record<string, string>
) => string;

export function splitTrailingUrlPunctuation(raw: string): {
  href: string;
  extra: string;
} {
  const href = raw.replace(/[),.;!?]+$/g, '');
  return { href, extra: raw.slice(href.length) };
}

export function looksLikeUrl(text: string): boolean {
  return /^https?:\/\//i.test(text.trim());
}

export function tryParseUrl(raw: string): URL | null {
  try {
    if (raw.startsWith('/')) {
      return new URL(raw, 'https://www.rendasua.com');
    }
    return new URL(raw);
  } catch {
    return null;
  }
}

function titleCaseSlug(slug: string): string {
  return slug
    .split(/[-_]/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function knownPathLabel(
  pathname: string,
  t: AssistantLinkTranslate
): string | null {
  const exact = KNOWN_PATH_LABELS[pathname];
  if (exact) return t(exact.key, exact.fallback);
  return null;
}

function storeLabel(hostname: string, t: AssistantLinkTranslate): string | null {
  if (hostname.includes('apps.apple.com')) {
    return t('assistant.link.appStore', 'App Store');
  }
  if (hostname.includes('play.google.com')) {
    return t('assistant.link.playStore', 'Google Play');
  }
  return null;
}

/** Human label for a chat link chip; prefers markdown text when it is not the raw URL. */
export function getAssistantLinkLabel(
  url: string,
  markdownText: string,
  t: AssistantLinkTranslate
): string {
  const trimmed = markdownText.trim();
  if (trimmed && !looksLikeUrl(trimmed)) return trimmed;

  const parsed = tryParseUrl(url);
  if (!parsed) return trimmed || url;

  const store = storeLabel(parsed.hostname, t);
  if (store) return store;

  const known = knownPathLabel(parsed.pathname, t);
  if (known) return known;

  if (parsed.pathname && parsed.pathname !== '/') {
    const last = parsed.pathname.split('/').filter(Boolean).pop();
    if (last && !/^[0-9a-f-]{36}$/i.test(last)) {
      return titleCaseSlug(decodeURIComponent(last));
    }
    return parsed.pathname;
  }

  return parsed.hostname.replace(/^www\./, '');
}

export function getAssistantLinkA11yLabel(
  url: string,
  displayLabel: string,
  t: AssistantLinkTranslate
): string {
  return t('assistant.link.openUrl', 'Open {{label}} — {{url}}', {
    label: displayLabel,
    url,
  });
}

export function isExternalAssistantUrl(url: string): boolean {
  if (url.startsWith('/')) return false;
  const parsed = tryParseUrl(url);
  if (!parsed) return true;
  const host = parsed.hostname;
  return !(host === 'rendasua.com' || host.endsWith('.rendasua.com'));
}

export type AutolinkPart =
  | { type: 'text'; text: string }
  | { type: 'link'; text: string; url: string };

/** Split plain text into text + bare https?:// link parts. */
export function autolinkPlainText(text: string): AutolinkPart[] {
  if (!text) return [];
  const parts: AutolinkPart[] = [];
  let last = 0;
  BARE_URL_RE.lastIndex = 0;
  for (const match of text.matchAll(BARE_URL_RE)) {
    const index = match.index ?? 0;
    if (index > last) {
      parts.push({ type: 'text', text: text.slice(last, index) });
    }
    const { href, extra } = splitTrailingUrlPunctuation(match[0]);
    if (href) {
      parts.push({ type: 'link', text: href, url: href });
    }
    if (extra) {
      parts.push({ type: 'text', text: extra });
    }
    last = index + match[0].length;
  }
  if (last < text.length) {
    parts.push({ type: 'text', text: text.slice(last) });
  }
  return parts.length ? parts : [{ type: 'text', text }];
}
