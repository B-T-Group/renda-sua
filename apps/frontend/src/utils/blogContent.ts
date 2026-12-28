import DOMPurify from 'dompurify';

export interface BlogTocItem {
  id: string;
  text: string;
}

export interface PreparedArticleHtml {
  beforeHtml: string;
  afterHtml: string;
  toc: BlogTocItem[];
}

const RTL_LANGUAGES = new Set(['ar', 'he', 'fa', 'ur']);

export function sanitizeBlogHtml(html: string): string {
  return DOMPurify.sanitize(html || '', {
    ALLOWED_TAGS: [
      'h2',
      'h3',
      'h4',
      'p',
      'ul',
      'ol',
      'li',
      'table',
      'thead',
      'tbody',
      'tr',
      'th',
      'td',
      'blockquote',
      'a',
      'strong',
      'em',
      'b',
      'i',
      'code',
      'pre',
      'br',
      'hr',
      'span',
    ],
    ALLOWED_ATTR: ['href', 'id', 'rel', 'target', 'colspan', 'rowspan'],
    ALLOW_DATA_ATTR: false,
  });
}

export function isRtlLanguage(language: string | undefined): boolean {
  return RTL_LANGUAGES.has((language || '').toLowerCase().split('-')[0]);
}

export function prepareArticleHtml(html: string): PreparedArticleHtml {
  const clean = sanitizeBlogHtml(html);
  const doc = new DOMParser().parseFromString(`<div id="blog-root">${clean}</div>`, 'text/html');
  const root = doc.getElementById('blog-root');
  if (!root) return { beforeHtml: clean, afterHtml: '', toc: [] };
  const toc = collectToc(root);
  const split = splitAfterTakeaways(root);
  return { beforeHtml: split.beforeHtml, afterHtml: split.afterHtml, toc };
}

function collectToc(root: HTMLElement): BlogTocItem[] {
  return Array.from(root.querySelectorAll('h2[id]'))
    .filter((heading) => heading.id && heading.id !== 'faq')
    .map((heading) => ({ id: heading.id, text: heading.textContent?.trim() || heading.id }));
}

function splitAfterTakeaways(root: HTMLElement): { beforeHtml: string; afterHtml: string } {
  const takeaways = Array.from(root.querySelectorAll('h2')).find(
    (heading) => (heading.textContent || '').trim().toLowerCase() === 'key takeaways'
  );
  if (!takeaways) return { beforeHtml: '', afterHtml: root.innerHTML };
  const list = takeaways.nextElementSibling;
  const anchor = list && list.tagName === 'UL' ? list : takeaways;
  return splitRoot(root, anchor);
}

function splitRoot(root: HTMLElement, anchor: Element): { beforeHtml: string; afterHtml: string } {
  const before: string[] = [];
  const after: string[] = [];
  let seen = false;
  Array.from(root.childNodes).forEach((node) => {
    const html = node instanceof Element ? node.outerHTML : node.textContent || '';
    if (!seen) before.push(html);
    else after.push(html);
    if (node === anchor) seen = true;
  });
  return { beforeHtml: before.join(''), afterHtml: after.join('') };
}

export function stringifyJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

export function withCanonicalJsonLd(
  jsonLd: Record<string, unknown> | null,
  canonical: string
): Record<string, unknown> | null {
  if (!jsonLd || Object.keys(jsonLd).length === 0) return null;
  const next = { ...jsonLd };
  if (!next.url) next.url = canonical;
  if (!next.mainEntityOfPage) next.mainEntityOfPage = canonical;
  return next;
}
