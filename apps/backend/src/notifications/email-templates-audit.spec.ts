import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { renderBrandedEmailHtml } from './email-layout.util';
import { formatOrderStatusLabel } from './email-template-data';

const TEMPLATES_ROOT = join(__dirname, 'templates');
const IDS_PATH = join(__dirname, 'resend-template-ids.json');
const DEAD_TEMPLATES = new Set(['business_weekly_store_digest', 'agent_orders_nearby_summary']);

function extractVars(html: string): string[] {
  const s = new Set<string>();
  const re = /\{\{\{([a-zA-Z0-9_]+)\}\}\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) s.add(m[1]);
  return [...s].sort();
}

function visibleText(html: string): string {
  return html
    .replace(/<head[\s\S]*?<\/head>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

describe('Email templates & layout guardrails', () => {
  const enFiles = readdirSync(join(TEMPLATES_ROOT, 'en')).filter((f) => f.endsWith('.html')).sort();
  const idMap = JSON.parse(readFileSync(IDS_PATH, 'utf-8')) as Record<string, string>;

  it('maps every template in resend-template-ids.json', () => {
    for (const file of enFiles) {
      const base = file.replace(/\.html$/, '');
      expect(idMap[base]).toBeTruthy();
      expect(idMap[base + '_fr']).toBeTruthy();
    }
  });

  it('never exposes raw DB ids, always has a CTA link, and enforces EN/FR parity on all reachable templates', () => {
    for (const file of enFiles) {
      const base = file.replace(/\.html$/, '');
      if (DEAD_TEMPLATES.has(base)) continue;
      const en = readFileSync(join(TEMPLATES_ROOT, 'en', file), 'utf-8');
      const fr = readFileSync(join(TEMPLATES_ROOT, 'fr', file), 'utf-8');
      const enVars = extractVars(en);
      const frVars = extractVars(fr);
      expect(enVars).toEqual(frVars);
      const idVars = enVars.filter((v) => /(^id$|Id$|_id$|uuid)/i.test(v));
      expect(idVars).toEqual([]);
      expect(en).toMatch(/<a\s+[^>]*href=/i);
      expect(fr).toMatch(/<a\s+[^>]*href=/i);
      expect(en).toContain('#0B2E6F');
      expect(fr).toContain('#0B2E6F');
      if (base.startsWith('business_')) {
        expect(en + fr).not.toMatch(/SERVICE_FEE_ROW_HTML|DELIVERY_FEE_ROW_HTML|service fee|frais de service/i);
      }
      const frText = visibleText(fr);
      expect(frText).not.toContain("'");
      expect(frText).not.toMatch(/ [?!:]/);
    }
  });

  it('formats order status enums into human-readable localized labels', () => {
    expect(formatOrderStatusLabel('ready_for_pickup', 'en')).toBe('Ready for pickup');
    expect(formatOrderStatusLabel('ready_for_pickup', 'fr')).toBe('Prête pour le retrait');
    expect(formatOrderStatusLabel('out_for_delivery', 'en')).toBe('Out for delivery');
    expect(formatOrderStatusLabel('out_for_delivery', 'fr')).toBe('En cours de livraison');
  });

  it('renders branded HTML safely with escaped content and CTA', () => {
    const html = renderBrandedEmailHtml({
      locale: 'fr',
      title: 'Test <script>',
      bodyHtml: '<p>Bonjour</p>',
      ctaLabel: 'Ouvrir',
      ctaUrl: 'https://app.rendasua.com/orders',
    });
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('https://app.rendasua.com/orders');
    expect(html).toContain('#0B7A3B');
  });
});
