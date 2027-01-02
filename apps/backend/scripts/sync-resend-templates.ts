/**
 * Sync HTML email templates from apps/backend/src/notifications/templates/{en,fr}
 * to Resend. Requires RESEND_API_KEY.
 *
 * Run from repo root:
 * - Dry run:       npm run sync:resend-templates -- --dry-run
 * - All templates: npm run sync:resend-templates
 * - One template:  npm run sync:resend-template -- en/my_template.html
 *   (bare filename syncs both en/ and fr/ when both files exist)
 */
import { readdir, readFile, realpath, stat, writeFile } from 'fs/promises';
import { dirname, join, relative, resolve, sep } from 'path';
import { Resend } from 'resend';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const DRY_RUN = process.argv.includes('--dry-run');
const RESEND_API_KEY = process.env.RESEND_API_KEY;
const DEFAULT_FROM =
  process.env.RESEND_FROM_EMAIL ?? 'Rendasua <noreply@rendasua.com>';
const PROD_APP_ORIGIN = 'https://app.rendasua.com';

const TEMPLATES_ROOT = join(__dirname, '../src/notifications/templates');
const IDS_PATH = join(__dirname, '../src/notifications/resend-template-ids.json');

if (!DRY_RUN && !RESEND_API_KEY) {
  console.error('Error: RESEND_API_KEY is not set');
  process.exit(1);
}

const resend = RESEND_API_KEY ? new Resend(RESEND_API_KEY) : null;

type TemplateVariable = {
  key: string;
  type: 'string' | 'number';
  fallbackValue?: string | number | null;
};

interface TemplateListItem {
  id: string;
  name: string;
}

const RESERVED = new Set([
  'FIRST_NAME',
  'LAST_NAME',
  'EMAIL',
  'RESEND_UNSUBSCRIBE_URL',
  'UNSUBSCRIBE_URL',
  'contact',
  'this',
]);

const SUBJECTS: Record<string, { en: string; fr: string }> = {
  // Client orders
  client_order_created: { en: 'Order placed — Rendasua', fr: 'Commande passée — Rendasua' },
  client_order_confirmed: { en: 'Order confirmed — Rendasua', fr: 'Commande confirmée — Rendasua' },
  client_order_preparing: { en: 'Your order is being prepared — Rendasua', fr: 'Votre commande est en préparation — Rendasua' },
  client_order_ready_for_pickup: { en: 'Your order is ready — Rendasua', fr: 'Votre commande est prête — Rendasua' },
  client_order_picked_up: { en: 'Your order has been picked up — Rendasua', fr: 'Votre commande a été récupérée — Rendasua' },
  client_order_in_transit: { en: 'Your order is on the way — Rendasua', fr: 'Votre commande est en route — Rendasua' },
  client_order_out_for_delivery: { en: 'Your order is out for delivery — Rendasua', fr: 'Votre commande est en cours de livraison — Rendasua' },
  client_order_delivered: { en: 'Your order has been delivered — Rendasua', fr: 'Votre commande a été livrée — Rendasua' },
  client_order_cancelled: { en: 'Order cancelled — Rendasua', fr: 'Commande annulée — Rendasua' },
  client_order_failed: { en: 'Delivery could not be completed — Rendasua', fr: 'La livraison n’a pas pu être effectuée — Rendasua' },
  client_order_refunded: { en: 'Your order has been refunded — Rendasua', fr: 'Votre commande a été remboursée — Rendasua' },
  client_order_payment_failed: { en: 'Action needed: payment failed — Rendasua', fr: 'Action requise\u00A0: paiement échoué — Rendasua' },
  // Business orders
  business_order_created: { en: 'New order received — Rendasua', fr: 'Nouvelle commande reçue — Rendasua' },
  business_order_confirmed: { en: 'Order confirmed — Rendasua', fr: 'Commande confirmée — Rendasua' },
  business_order_preparing: { en: 'Order in preparation — Rendasua', fr: 'Commande en préparation — Rendasua' },
  business_order_ready_for_pickup: { en: 'Order ready for pickup — Rendasua', fr: 'Commande prête pour le retrait — Rendasua' },
  business_order_picked_up: { en: 'Order picked up by agent — Rendasua', fr: 'Commande récupérée par l’agent — Rendasua' },
  business_order_in_transit: { en: 'Order in transit — Rendasua', fr: 'Commande en transit — Rendasua' },
  business_order_out_for_delivery: { en: 'Order out for delivery — Rendasua', fr: 'Commande en cours de livraison — Rendasua' },
  business_order_delivered: { en: 'Order delivered — Rendasua', fr: 'Commande livrée — Rendasua' },
  business_order_cancelled: { en: 'Order cancelled — Rendasua', fr: 'Commande annulée — Rendasua' },
  business_order_failed: { en: 'Delivery failed — Rendasua', fr: 'Livraison échouée — Rendasua' },
  business_order_refunded: { en: 'Order refunded — Rendasua', fr: 'Commande remboursée — Rendasua' },
  // Agent orders
  agent_order_assigned: { en: 'New delivery assigned to you — Rendasua', fr: 'Nouvelle livraison assignée — Rendasua' },
  agent_order_picked_up: { en: 'Order pickup recorded — Rendasua', fr: 'Collecte enregistrée — Rendasua' },
  agent_order_in_transit: { en: 'Delivery in transit — Rendasua', fr: 'Livraison en transit — Rendasua' },
  agent_order_out_for_delivery: { en: 'Out for delivery — Rendasua', fr: 'En cours de livraison — Rendasua' },
  agent_order_delivered: { en: 'Delivery completed — Rendasua', fr: 'Livraison terminée — Rendasua' },
  agent_order_cancelled: { en: 'Delivery assignment cancelled — Rendasua', fr: 'Mission de livraison annulée — Rendasua' },
  agent_order_failed: { en: 'Delivery marked as failed — Rendasua', fr: 'Livraison marquée comme échouée — Rendasua' },
  agent_order_payment_failed: { en: 'Pay-on-delivery payment failed — Rendasua', fr: 'Échec du paiement à la livraison — Rendasua' },
  agent_order_proximity: { en: 'Order near you — Rendasua', fr: 'Commande à proximité — Rendasua' },
  agent_orders_nearby_summary: { en: 'Orders near you — Rendasua', fr: 'Commandes à proximité — Rendasua' },
  // Referrals & first order
  client_first_order_completed: { en: 'Your first order is complete — Rendasua', fr: 'Votre première commande est terminée — Rendasua' },
  client_referral_reward: { en: 'Your referral reward is ready — Rendasua', fr: 'Votre récompense de parrainage est prête — Rendasua' },
  agent_business_referred: { en: 'New business referral — Rendasua', fr: 'Nouveau commerce parrainé — Rendasua' },
  // Rentals
  business_rental_booking_request: { en: 'New rental booking request — Rendasua', fr: 'Nouvelle demande de location — Rendasua' },
  client_rental_request_accepted: { en: 'Your rental request was accepted — Rendasua', fr: 'Demande de location acceptée — Rendasua' },
  client_rental_request_rejected: { en: 'Update on your rental request — Rendasua', fr: 'Demande de location refusée — Rendasua' },
  business_rental_ending_soon: { en: 'Rental ends in 30 minutes — Rendasua', fr: 'Location — fin dans 30 minutes — Rendasua' },
  client_rental_ending_soon: { en: 'Your rental ends in 30 minutes — Rendasua', fr: 'Location — fin dans 30 minutes — Rendasua' },
  business_rental_period_ended: { en: 'Rental period ended — Rendasua', fr: 'Location — fin de période — Rendasua' },
  client_rental_period_ended: { en: 'Your rental period has ended — Rendasua', fr: 'Location — fin de période — Rendasua' },
  business_rental_listing_approved: { en: 'Rental listing approved — Rendasua', fr: 'Annonce de location approuvée — Rendasua' },
  business_rental_listing_rejected: { en: 'Rental listing not approved — Rendasua', fr: 'Annonce de location non approuvée — Rendasua' },
  business_rental_listing_ai_proposal: { en: 'Suggestions for your rental listing — Rendasua', fr: 'Suggestions pour votre annonce de location — Rendasua' },
  // Sale items, appeals, interest, delegation, digest
  business_sale_item_approved: { en: 'Your product was approved — Rendasua', fr: 'Votre produit a été approuvé — Rendasua' },
  business_sale_item_rejected: { en: 'Your product was not approved — Rendasua', fr: 'Votre produit n’a pas été approuvé — Rendasua' },
  business_sale_item_ai_proposal: { en: 'Suggestions for your product — Rendasua', fr: 'Suggestions pour votre produit — Rendasua' },
  business_item_appeal_received: { en: 'We received your appeal — Rendasua', fr: 'Nous avons reçu votre recours — Rendasua' },
  business_item_appeal_decided: { en: 'Decision on your appeal — Rendasua', fr: 'Décision sur votre recours — Rendasua' },
  business_product_interest: { en: 'New product interest — Rendasua', fr: 'Nouvel intérêt produit — Rendasua' },
  business_weekly_store_digest: { en: 'Weekly store update — Rendasua', fr: 'Bilan boutique de la semaine — Rendasua' },
  location_delegation_invite: { en: 'Location invitation — Rendasua', fr: 'Invitation de gestion — Rendasua' },
};

export function subjectForTemplate(name: string): string {
  const isFr = name.endsWith('_fr');
  const base = isFr ? name.slice(0, -3) : name;
  const entry = SUBJECTS[base];
  if (entry) return isFr ? entry.fr : entry.en;
  return isFr ? 'Mise à jour — Rendasua' : 'Update — Rendasua';
}

/** Prod-safe fallback URLs so older prod code without actionUrl still renders valid CTAs. */
export function fallbackActionUrlForTemplate(name: string): string {
  const base = name.endsWith('_fr') ? name.slice(0, -3) : name;
  if (base.includes('_order_')) return PROD_APP_ORIGIN + '/orders';
  if (base === 'business_rental_booking_request' || base === 'business_rental_ending_soon' || base === 'business_rental_period_ended') {
    return PROD_APP_ORIGIN + '/business/rentals/requests';
  }
  if (base.startsWith('business_rental_listing_')) return PROD_APP_ORIGIN + '/business/rentals/catalog';
  if (base === 'client_rental_request_accepted' || base === 'client_rental_request_rejected') {
    return PROD_APP_ORIGIN + '/rentals/requests';
  }
  if (base === 'client_rental_ending_soon' || base === 'client_rental_period_ended') {
    return PROD_APP_ORIGIN + '/rentals';
  }
  if (base.startsWith('business_sale_item_') || base.startsWith('business_item_appeal_')) {
    return PROD_APP_ORIGIN + '/business/items';
  }
  if (base === 'business_product_interest') return PROD_APP_ORIGIN + '/business/product-interest';
  if (base === 'agent_business_referred') return PROD_APP_ORIGIN + '/dashboard';
  if (base === 'client_referral_reward') return PROD_APP_ORIGIN + '/accounts';
  if (base === 'client_first_order_completed') return PROD_APP_ORIGIN + '/orders';
  return PROD_APP_ORIGIN;
}

function extractVariables(templateName: string, html: string): TemplateVariable[] {
  const re = /\{\{\{([a-zA-Z0-9_]+)\}\}\}/g;
  const map = new Map<string, TemplateVariable>();
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const key = m[1];
    if (map.has(key)) continue;
    if (RESERVED.has(key)) {
      console.warn('Warning: skipped reserved variable "' + key + '"');
      continue;
    }
    const isUrlKey = key === 'actionUrl' || key === 'orderUrl' || key === 'dashboardUrl' || key === 'acceptUrl';
    const fallbackValue = isUrlKey
      ? fallbackActionUrlForTemplate(templateName)
      : key === 'currentYear'
        ? String(new Date().getFullYear())
        : '';
    map.set(key, { key, type: 'string', fallbackValue });
    const upperKey = key.toUpperCase();
    if (!map.has(upperKey) && !RESERVED.has(upperKey)) {
      map.set(upperKey, { key: upperKey, type: 'string', fallbackValue });
    }
  }
  return Array.from(map.values());
}

let cachedTemplates: TemplateListItem[] | null = null;

async function listAllTemplates(): Promise<TemplateListItem[]> {
  if (cachedTemplates) return cachedTemplates;
  if (!resend) return [];
  const all: TemplateListItem[] = [];
  let after: string | undefined;
  do {
    const { data, error } = await resend.templates.list({
      limit: 100,
      ...(after ? { after } : {}),
    });
    if (error) {
      throw new Error('list templates failed: ' + JSON.stringify(error));
    }
    const chunk = data?.data ?? [];
    all.push(...chunk);
    after =
      data?.has_more && chunk.length > 0
        ? chunk[chunk.length - 1].id
        : undefined;
  } while (after);
  cachedTemplates = all;
  return all;
}

async function findByName(name: string): Promise<TemplateListItem | null> {
  const templates = await listAllTemplates();
  return templates.find((t) => t.name === name) ?? null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function createAndPublish(
  name: string,
  html: string,
  variables: TemplateVariable[]
): Promise<string> {
  if (!resend) throw new Error('Resend client not initialized');
  const { data, error } = await resend.templates.create({
    name,
    from: DEFAULT_FROM,
    subject: subjectForTemplate(name),
    html,
    variables: variables.length > 0 ? variables : undefined,
  });
  if (error) throw new Error('create ' + name + ': ' + JSON.stringify(error));
  const id = data?.id;
  if (!id) throw new Error('create ' + name + ': no id returned');
  console.log('Created template: ' + name + ' (' + id + ')');
  await sleep(600);
  const pub = await resend.templates.publish(id);
  if (pub.error) console.warn('Publish warning ' + name + ': ' + JSON.stringify(pub.error));
  else console.log('Published: ' + name);
  await sleep(600);
  return id;
}

async function updateAndPublish(
  id: string,
  name: string,
  html: string,
  variables: TemplateVariable[]
): Promise<void> {
  if (!resend) throw new Error('Resend client not initialized');
  const { error } = await resend.templates.update(id, {
    name,
    from: DEFAULT_FROM,
    subject: subjectForTemplate(name),
    html,
    variables: variables.length > 0 ? variables : undefined,
  });
  if (error) throw new Error('update ' + name + ': ' + JSON.stringify(error));
  console.log('Updated template: ' + name + ' (' + id + ')');
  await sleep(600);
  const pub = await resend.templates.publish(id);
  if (pub.error) console.warn('Publish warning ' + name + ': ' + JSON.stringify(pub.error));
  else console.log('Published: ' + name);
  await sleep(600);
}

async function processFile(
  locale: 'en' | 'fr',
  filename: string,
  idMap: Record<string, string>
): Promise<void> {
  const base = filename.replace(/\.html$/, '');
  const resendName = locale === 'fr' ? base + '_fr' : base;
  const filePath = join(TEMPLATES_ROOT, locale, filename);
  const html = await readFile(filePath, 'utf-8');
  const variables = extractVariables(resendName, html);
  const subject = subjectForTemplate(resendName);
  if (DRY_RUN) {
    console.log('[DRY RUN] ' + resendName + ' | subject: ' + subject + ' | vars: ' + variables.filter(v => v.key !== v.key.toUpperCase()).map(v => v.key + (v.fallbackValue ? '=' + v.fallbackValue : '')).join(', '));
    return;
  }
  const existing = await findByName(resendName);
  let id: string;
  if (existing) {
    await updateAndPublish(existing.id, resendName, html, variables);
    id = existing.id;
  } else {
    id = await createAndPublish(resendName, html, variables);
  }
  idMap[resendName] = id;
}

async function syncSingleTemplate(arg: string): Promise<void> {
  const normalized = arg.replace(/^templates\//, '');
  const targets: Array<{ locale: 'en' | 'fr'; filename: string }> = [];
  if (normalized.startsWith('en/') || normalized.startsWith('fr/')) {
    const [loc, file] = normalized.split('/') as ['en' | 'fr', string];
    targets.push({ locale: loc, filename: file.endsWith('.html') ? file : file + '.html' });
  } else {
    const file = normalized.endsWith('.html') ? normalized : normalized + '.html';
    for (const loc of ['en', 'fr'] as const) {
      try {
        const p = resolve(TEMPLATES_ROOT, loc, file);
        const real = await realpath(p);
        const rel = relative(TEMPLATES_ROOT, real);
        if (!rel.startsWith('..') && !rel.startsWith(sep) && (await stat(real)).isFile()) {
          targets.push({ locale: loc, filename: file });
        }
      } catch {
        // missing locale
      }
    }
  }
  if (targets.length === 0) {
    throw new Error('No template files matched: ' + arg);
  }
  const raw = await readFile(IDS_PATH, 'utf-8');
  const idMap = JSON.parse(raw) as Record<string, string>;
  for (const t of targets) {
    await processFile(t.locale, t.filename, idMap);
  }
  if (!DRY_RUN) {
    await writeFile(IDS_PATH, JSON.stringify(idMap, null, 2) + '\n', 'utf-8');
    console.log('Wrote template ids: ' + IDS_PATH);
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2).filter((a) => a !== '--dry-run');
  if (args[0]) {
    await syncSingleTemplate(args[0]);
    return;
  }
  console.log(DRY_RUN ? 'Resend template sync (DRY RUN)' : 'Resend template sync');
  console.log('Templates: ' + TEMPLATES_ROOT);
  console.log('From: ' + DEFAULT_FROM + '\n');

  const enDir = join(TEMPLATES_ROOT, 'en');
  const frDir = join(TEMPLATES_ROOT, 'fr');
  const enFiles = (await readdir(enDir)).filter((f) => f.endsWith('.html')).sort();
  const frFiles = (await readdir(frDir)).filter((f) => f.endsWith('.html')).sort();

  const raw = await readFile(IDS_PATH, 'utf-8');
  const idMap = JSON.parse(raw) as Record<string, string>;

  for (const f of enFiles) {
    await processFile('en', f, idMap);
  }
  for (const f of frFiles) {
    await processFile('fr', f, idMap);
  }

  if (!DRY_RUN) {
    const sorted = Object.fromEntries(Object.entries(idMap).sort(([a], [b]) => a.localeCompare(b)));
    await writeFile(IDS_PATH, JSON.stringify(sorted, null, 2) + '\n', 'utf-8');
    console.log('Wrote template ids: ' + IDS_PATH);
  }
  console.log('Done.');
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(__filename)) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
