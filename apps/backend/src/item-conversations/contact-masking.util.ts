export type MaskedKind = 'phone' | 'link' | 'email' | 'contact';

export interface MaskResult {
  text: string;
  wasMasked: boolean;
  maskedKinds: MaskedKind[];
}

const CURRENCY_SUFFIX_RE =
  /^\s*(?:xaf|xof|fcfa|cfa|cdf|usd|cad|eur|gbp|ngn|ghs|kes|fc|\$|€|£)\b/i;

const EMAIL_RE = /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g;

// Explicit URLs, www.*, and common messaging/social/shortener domains
const URL_RE =
  /(?:https?:\/\/[^\s<>"')\]]+|\bwww\.[^\s<>"')\]]+|\b(?:wa\.me|api\.whatsapp\.com|chat\.whatsapp\.com|whatsapp\.com|t\.me|telegram\.me|bit\.ly|tinyurl\.com|goo\.gl|instagram\.com|facebook\.com|fb\.com|fb\.me|tiktok\.com|snapchat\.com|x\.com|twitter\.com|linkedin\.com|youtu\.be|youtube\.com)(?:\/[^\s<>"')\]]*)?\b|\b[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.(?:com|net|org|io|co|cm|ga|cd|ca|fr|uk|me|app|shop|store|site|online|xyz|info|biz|gg|ly)(?:\/[^\s<>"')\]]*)?\b)/gi;

// Social/WhatsApp handle mentions like "whatsapp: @foo", "ig @shop_cm", "insta: shop.cm"
const SOCIAL_HANDLE_RE =
  /\b(?:whatsapp|whats\s*app|watsapp|wa|insta|instagram|ig|telegram|tg|snap|snapchat|tiktok)\s*(?::|is|c'est|c’est|at|sur|au|->|=)?\s*@[a-zA-Z0-9._-]{2,}\b/gi;

// Candidate phone numbers: optional + or 00 prefix, followed by digits separated by spaces, dashes, dots, or parentheses.
// Must contain at least 7 digits total and not be immediately followed by a currency word/symbol.
const PHONE_CANDIDATE_RE =
  /(?:\+|\b00)?\d[\d\s().-]{5,18}\d\b/g;

function countDigits(value: string): number {
  let count = 0;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code >= 48 && code <= 57) count++;
  }
  return count;
}

/**
 * Masks phone numbers, WhatsApp links/handles, emails, and URLs so item
 * conversations stay on Rendasua. Carefully preserves prices (e.g. "28 500 XAF"),
 * times ("10:42"), and short numbers.
 */
export function maskContactInfo(input: string): MaskResult {
  if (!input) {
    return { text: '', wasMasked: false, maskedKinds: [] };
  }

  const kinds = new Set<MaskedKind>();
  let out = input;

  // 1. Emails first (before URLs match the domain part)
  out = out.replace(EMAIL_RE, () => {
    kinds.add('email');
    return '[email hidden]';
  });

  // 2. Social/messaging handles
  out = out.replace(SOCIAL_HANDLE_RE, () => {
    kinds.add('contact');
    return '[contact hidden]';
  });

  // 3. URLs and WhatsApp/social links
  out = out.replace(URL_RE, () => {
    kinds.add('link');
    return '[link hidden]';
  });

  // 4. Phone numbers (7..15 digits, not a currency amount)
  out = out.replace(PHONE_CANDIDATE_RE, (match, offset: number, full: string) => {
    const digits = countDigits(match);
    if (digits < 7 || digits > 15) {
      return match;
    }
    const after = full.slice(offset + match.length);
    if (CURRENCY_SUFFIX_RE.test(after)) {
      return match;
    }
    // Avoid masking ISO dates like 2027-01-01
    if (/^\d{4}-\d{2}-\d{2}$/.test(match.trim())) {
      return match;
    }
    kinds.add('phone');
    return '[number hidden]';
  });

  return {
    text: out,
    wasMasked: kinds.size > 0,
    maskedKinds: Array.from(kinds),
  };
}
