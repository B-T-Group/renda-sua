import * as cheerio from 'cheerio';
import type { Element } from 'domhandler';

const ALLOWED_TAGS = new Set([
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
]);

const DROP_TAGS = new Set(['script', 'style', 'iframe', 'object', 'embed', 'link', 'meta']);

export function sanitizeArticleHtml(html: string): string {
  const $ = cheerio.load(`<div id="blog-sanitize-root">${html || ''}</div>`, null, false);
  const root = $('#blog-sanitize-root');
  root.find('*').each((_index, element) => cleanElement($, element as Element));
  return root.html() || '';
}

function cleanElement($: cheerio.CheerioAPI, element: Element): void {
  const tag = String(element.tagName || element.name || '').toLowerCase();
  const node = $(element);
  if (DROP_TAGS.has(tag)) {
    node.remove();
    return;
  }
  if (!ALLOWED_TAGS.has(tag)) {
    node.replaceWith(node.contents());
    return;
  }
  stripUnsafeAttributes(element);
  if (tag === 'a') cleanLink(element);
}

function stripUnsafeAttributes(element: Element): void {
  if (!element.attribs) return;
  const attribs = { ...element.attribs };
  for (const name of Object.keys(attribs)) {
    if (!allowedAttribute(element.tagName || element.name || '', name)) {
      delete element.attribs[name];
    }
  }
}

function allowedAttribute(tagName: string, name: string): boolean {
  const tag = String(tagName || '').toLowerCase();
  const attr = name.toLowerCase();
  if (attr.startsWith('on')) return false;
  if (tag === 'a') return ['href', 'name', 'rel', 'target'].includes(attr);
  if (tag === 'h2' || tag === 'h3') return attr === 'id';
  if (tag === 'th' || tag === 'td') return attr === 'colspan' || attr === 'rowspan';
  return false;
}

function cleanLink(element: Element): void {
  if (!element.attribs) element.attribs = {};
  const href = String(element.attribs.href || '').trim();
  if (!/^(https?:|mailto:|\/|#)/i.test(href)) {
    delete element.attribs.href;
  }
  element.attribs.rel = 'noopener noreferrer';
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
