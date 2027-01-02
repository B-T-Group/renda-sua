import * as cheerio from 'cheerio';
import { URL_IMPORT_SHOPIFY_FETCH_LIMIT } from './url-import.constants';
import { normalizeWeightUnit } from '../common/weight-units';
import type {
  ExtractedRawProduct,
  UrlImportProductAttributes,
} from './url-import.types';

export function isShopifyPage(html: string): boolean {
  return /cdn\.shopify\.com|Shopify\.(?:shop|theme|currency)\b|shopify-section/.test(
    html
  );
}

function resolveAbsoluteUrl(
  raw: string | undefined | null,
  baseUrl: string
): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('javascript:')) {
    return null;
  }
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
      return null;
    }
    return resolved.toString();
  } catch {
    return null;
  }
}

export function parseNumericPrice(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Math.round(raw * 100) / 100;
  }
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(/[^0-9.,]/g, '').trim();
  if (!cleaned) return null;

  let normalized = cleaned;
  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');
  if (lastComma > lastDot) {
    const afterComma = cleaned.slice(lastComma + 1);
    if (afterComma.length <= 2) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else {
    normalized = cleaned.replace(/,/g, '');
  }

  const num = Number(normalized);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num * 100) / 100;
}

function cleanText(raw: unknown, maxLen = 1000): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function structuredProductAttributes(
  node: Record<string, unknown>
): UrlImportProductAttributes {
  const out: UrlImportProductAttributes = {};
  const color = cleanText(node.color, 80);
  if (color) out.color = color;
  const model =
    typeof node.model === 'object' && node.model
      ? cleanText((node.model as Record<string, unknown>).name, 120)
      : cleanText(node.model, 120);
  if (model) out.model = model;

  const quantity = (raw: unknown): { value: number; unit: string } | null => {
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      const q = raw as Record<string, unknown>;
      const value = parseNumericPrice(q.value);
      const unit =
        typeof q.unitCode === 'string'
          ? q.unitCode
          : typeof q.unitText === 'string'
          ? q.unitText
          : '';
      return value && unit ? { value, unit: unit.trim() } : null;
    }
    if (typeof raw === 'string') {
      const m = raw.trim().match(/^(\d+(?:[.,]\d+)?)\s*([a-zA-Z]+)$/);
      if (m) {
        const value = parseNumericPrice(m[1]);
        if (value) return { value, unit: m[2] };
      }
    }
    return null;
  };

  const unitAliases: Record<string, string> = {
    GRM: 'g',
    KGM: 'kg',
    LBR: 'lb',
    ONZ: 'oz',
    CMT: 'cm',
    MMT: 'mm',
    MTR: 'm',
    INH: 'inch',
    FOT: 'ft',
  };
  const weight = quantity(node.weight);
  if (weight) {
    const unit = normalizeWeightUnit(
      unitAliases[weight.unit.toUpperCase()] ?? weight.unit
    );
    if (unit && weight.value <= 99_999_999.99) {
      out.weight = weight.value;
      out.weightUnit = unit;
    }
  }

  const size = cleanText(node.size, 200);
  if (size) {
    out.dimensions = size;
  } else {
    const length = quantity(node.depth ?? node.length);
    const width = quantity(node.width);
    const height = quantity(node.height);
    const parts = [length, width, height];
    if (parts.every((part) => part !== null)) {
      const units = parts.map((part) => {
        const u = part!.unit;
        return (unitAliases[u.toUpperCase()] ?? u).toLowerCase();
      });
      if (
        units.every((u) => u === units[0]) &&
        ['cm', 'mm', 'm', 'inch', 'ft'].includes(units[0])
      ) {
        out.dimensions =
          parts.map((part) => part!.value).join('x') + ' ' + units[0];
      }
    }
  }

  const condition =
    typeof node.itemCondition === 'string' ? node.itemCondition : '';
  if (/UsedCondition$/i.test(condition)) out.isUsed = true;
  else if (/NewCondition$/i.test(condition)) out.isUsed = false;
  return out;
}

function shopifyProductAttributes(
  p: Record<string, unknown>,
  variants: unknown[]
): UrlImportProductAttributes {
  const out: UrlImportProductAttributes = {};
  const grams = variants.map((v) =>
    v && typeof v === 'object' ? (v as Record<string, unknown>).grams : null
  );
  if (
    grams.length > 0 &&
    typeof grams[0] === 'number' &&
    Number.isFinite(grams[0]) &&
    grams[0] > 0 &&
    grams[0] <= 99_999_999.99 &&
    grams.every((g) => g === grams[0])
  ) {
    const value = grams[0] as number;
    out.weight =
      value >= 1000 ? Math.round(value) / 1000 : Math.round(value * 100) / 100;
    out.weightUnit = value >= 1000 ? 'kg' : 'g';
    if (!out.weight) {
      delete out.weight;
      delete out.weightUnit;
    }
  }

  const options = Array.isArray(p.options) ? p.options : [];
  for (const option of options) {
    if (!option || typeof option !== 'object') continue;
    const o = option as Record<string, unknown>;
    const name = cleanText(o.name, 80).toLowerCase();
    const values = Array.isArray(o.values)
      ? o.values.map((v) => cleanText(v, 80)).filter(Boolean)
      : [];
    // Only use an option when it identifies one unambiguous value.
    if (values.length !== 1) continue;
    if (name === 'color' || name === 'colour' || name === 'couleur') {
      out.color = values[0];
    } else if (
      name === 'size' ||
      name === 'taille' ||
      name === 'dimensions' ||
      name === 'dimension'
    ) {
      out.dimensions = values[0];
    }
  }
  return out;
}

export function getShopifyJsonUrl(pageUrl: string): string | null {
  try {
    const u = new URL(pageUrl);
    const path = u.pathname.replace(/\/+$/, '');
    const productMatch = path.match(/^(\/collections\/[^/]+)?\/products\/([^/]+)$/);
    if (productMatch) {
      return u.origin + '/products/' + encodeURIComponent(productMatch[2]) + '.json';
    }
    const collectionMatch = path.match(/^\/collections\/([^/]+)$/);
    if (collectionMatch) {
      return (
        u.origin +
        '/collections/' +
        encodeURIComponent(collectionMatch[1]) +
        '/products.json?limit=' + URL_IMPORT_SHOPIFY_FETCH_LIMIT
      );
    }
    return null;
  } catch {
    return null;
  }
}

export function parseShopifyProductsJson(
  payload: unknown,
  baseUrl: string,
  pageCurrency?: string | null
): ExtractedRawProduct[] {
  if (!payload || typeof payload !== 'object') return [];
  const obj = payload as Record<string, unknown>;
  const list: unknown[] = Array.isArray(obj.products)
    ? obj.products
    : obj.product && typeof obj.product === 'object'
      ? [obj.product]
      : [];

  let origin = '';
  try {
    origin = new URL(baseUrl).origin;
  } catch {
    origin = '';
  }

  const out: ExtractedRawProduct[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const p = item as Record<string, unknown>;
    const name = cleanText(p.title, 200);
    if (!name) continue;

    const variants = Array.isArray(p.variants) ? p.variants : [];
    const firstVariant =
      variants[0] && typeof variants[0] === 'object'
        ? (variants[0] as Record<string, unknown>)
        : null;

    const images = Array.isArray(p.images) ? p.images : [];
    const firstImg =
      images[0] && typeof images[0] === 'object'
        ? (images[0] as Record<string, unknown>).src
        : typeof (p.image as Record<string, unknown> | undefined)?.src === 'string'
          ? (p.image as Record<string, unknown>).src
          : null;

    const handle = typeof p.handle === 'string' ? p.handle : null;
    const productUrl = handle && origin ? origin + '/products/' + handle : baseUrl;

    out.push({
      name,
      description: cleanText(p.body_html, 1500) || null,
      brand: cleanText(p.vendor, 120) || null,
      categoryHint: cleanText(p.product_type, 120) || null,
      sku: cleanText(firstVariant?.sku, 80) || null,
      productUrl,
      imageUrl: resolveAbsoluteUrl(
        typeof firstImg === 'string' ? firstImg : null,
        baseUrl
      ),
      price: parseNumericPrice(firstVariant?.price),
      currency: pageCurrency ?? null,
      source: 'shopify_json',
      ...shopifyProductAttributes(p, variants),
    });
  }
  return out;
}

function extractImageFromLd(imageField: unknown, baseUrl: string): string | null {
  if (!imageField) return null;
  if (typeof imageField === 'string') {
    return resolveAbsoluteUrl(imageField, baseUrl);
  }
  if (Array.isArray(imageField)) {
    for (const entry of imageField) {
      const resolved = extractImageFromLd(entry, baseUrl);
      if (resolved) return resolved;
    }
    return null;
  }
  if (typeof imageField === 'object') {
    const obj = imageField as Record<string, unknown>;
    return (
      resolveAbsoluteUrl(
        typeof obj.url === 'string'
          ? obj.url
          : typeof obj.contentUrl === 'string'
            ? obj.contentUrl
            : null,
        baseUrl
      ) ?? null
    );
  }
  return null;
}

function extractOfferFromLd(offersField: unknown): {
  price: number | null;
  currency: string | null;
  url: string | null;
} {
  if (!offersField) return { price: null, currency: null, url: null };
  const list = Array.isArray(offersField) ? offersField : [offersField];
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const o = entry as Record<string, unknown>;
    const spec = o.priceSpecification as Record<string, unknown> | undefined;
    const price =
      parseNumericPrice(o.price) ??
      parseNumericPrice(o.lowPrice) ??
      parseNumericPrice(spec?.price);
    const currency =
      typeof o.priceCurrency === 'string'
        ? o.priceCurrency.trim().toUpperCase()
        : typeof spec?.priceCurrency === 'string'
          ? spec.priceCurrency.trim().toUpperCase()
          : null;
    const url = typeof o.url === 'string' ? o.url : null;
    if (price !== null || currency !== null) {
      return { price, currency, url };
    }
  }
  return { price: null, currency: null, url: null };
}

function hasSchemaType(node: Record<string, unknown>, target: string): boolean {
  const t = node['@type'];
  if (typeof t === 'string') return t.toLowerCase() === target.toLowerCase();
  if (Array.isArray(t)) {
    return t.some(
      (item) => typeof item === 'string' && item.toLowerCase() === target.toLowerCase()
    );
  }
  return false;
}

function parseJsonLdProductNode(
  node: Record<string, unknown>,
  baseUrl: string
): ExtractedRawProduct | null {
  const name = cleanText(node.name, 200);
  if (!name) return null;

  const offer = extractOfferFromLd(node.offers);
  const brandField = node.brand;
  const brand =
    typeof brandField === 'string'
      ? cleanText(brandField, 120)
      : brandField && typeof brandField === 'object'
        ? cleanText((brandField as Record<string, unknown>).name, 120)
        : null;

  const sku =
    cleanText(node.sku, 80) ||
    cleanText(node.gtin13, 80) ||
    cleanText(node.gtin, 80) ||
    cleanText(node.mpn, 80) ||
    null;

  const productUrl =
    resolveAbsoluteUrl(
      typeof node.url === 'string' ? node.url : offer.url,
      baseUrl
    ) ?? null;

  return {
    name,
    description: cleanText(node.description, 1500) || null,
    brand: brand || null,
    categoryHint: cleanText(node.category, 120) || null,
    sku,
    productUrl,
    imageUrl: extractImageFromLd(node.image, baseUrl),
    price: offer.price,
    currency: offer.currency,
    source: 'json_ld',
    ...structuredProductAttributes(node),
  };
}

function walkJsonLdNode(
  node: unknown,
  baseUrl: string,
  out: ExtractedRawProduct[]
): void {
  if (!node) return;
  if (Array.isArray(node)) {
    for (const item of node) walkJsonLdNode(item, baseUrl, out);
    return;
  }
  if (typeof node !== 'object') return;
  const obj = node as Record<string, unknown>;

  if (Array.isArray(obj['@graph'])) {
    walkJsonLdNode(obj['@graph'], baseUrl, out);
  }

  if (hasSchemaType(obj, 'Product') || hasSchemaType(obj, 'ProductGroup')) {
    const parsed = parseJsonLdProductNode(obj, baseUrl);
    if (parsed) {
      if (Array.isArray(obj.hasVariant) && obj.hasVariant.length > 0) {
        const firstVar = obj.hasVariant[0];
        if (firstVar && typeof firstVar === 'object') {
          const v = parseJsonLdProductNode(
            firstVar as Record<string, unknown>,
            baseUrl
          );
          if (v) {
            parsed.price = parsed.price ?? v.price;
            parsed.currency = parsed.currency ?? v.currency;
            parsed.imageUrl = parsed.imageUrl ?? v.imageUrl;
            parsed.sku = parsed.sku ?? v.sku;
          }
        }
      }
      out.push(parsed);
    }
    return;
  }

  if (hasSchemaType(obj, 'ItemList') && Array.isArray(obj.itemListElement)) {
    for (const el of obj.itemListElement) {
      if (!el || typeof el !== 'object') continue;
      const elObj = el as Record<string, unknown>;
      if (elObj.item && typeof elObj.item === 'object') {
        walkJsonLdNode(elObj.item, baseUrl, out);
      } else {
        walkJsonLdNode(elObj, baseUrl, out);
      }
    }
  }
}

function extractShopifyCards(
  $: cheerio.CheerioAPI,
  html: string,
  baseUrl: string,
  currency: string | null
): ExtractedRawProduct[] {
  if (!isShopifyPage(html)) {
    return [];
  }
  let page: URL;
  try {
    page = new URL(baseUrl);
  } catch {
    return [];
  }
  // A single product page should not import its related-product cards.
  if (/\/products\/[^/]+\/?$/.test(page.pathname)) return [];

  const productHandle = (href: string | undefined): string | null => {
    const resolved = resolveAbsoluteUrl(href, baseUrl);
    if (!resolved) return null;
    const url = new URL(resolved);
    if (
      url.hostname.replace(/^www\./, '') !== page.hostname.replace(/^www\./, '')
    ) {
      return null;
    }
    const match = url.pathname.match(
      /^(?:\/[a-z]{2}(?:-[a-z]{2})?)?(?:\/collections\/[^/]+)?\/products\/([^/]+)\/?$/i
    );
    return match ? match[1] : null;
  };

  // Summarize product links once so finding card boundaries stays linear in page size.
  type DomNode = {
    parent: DomNode | null;
    children?: DomNode[];
    tagName?: string;
    attribs?: Record<string, string>;
  };
  const summaries = new Map<DomNode, { handle: string | null; mixed: boolean }>();
  const root = $.root().get(0) as unknown as DomNode | undefined;
  if (root) {
    const order: DomNode[] = [];
    const stack: DomNode[] = [root];
    while (stack.length > 0) {
      const node = stack.pop() as DomNode;
      order.push(node);
      if (node.children) {
        for (const child of node.children) stack.push(child);
      }
    }
    for (let i = order.length - 1; i >= 0; i--) {
      const node = order[i];
      const summary = summaries.get(node) ?? { handle: null, mixed: false };
      if (node.tagName === 'a') {
        const handle = productHandle(node.attribs?.href);
        if (handle) summary.handle = handle;
      }
      summaries.set(node, summary);
      if (node.parent && summary.handle) {
        const parentSummary = summaries.get(node.parent) ?? { handle: null, mixed: false };
        if (parentSummary.handle && parentSummary.handle !== summary.handle) {
          parentSummary.mixed = true;
        }
        parentSummary.handle = parentSummary.handle ?? summary.handle;
        parentSummary.mixed = parentSummary.mixed || summary.mixed;
        summaries.set(node.parent, parentSummary);
      }
    }
  }

  const products = new Map<string, ExtractedRawProduct>();
  $('a[href*="/products/"]').each((_i, el) => {
    const link = $(el);
    if (link.closest('nav, header, footer').length > 0) return;
    const handle = productHandle(link.attr('href'));
    if (!handle || products.has(handle)) return;

    // Walk up to the largest container that refers only to this product.
    let card = link;
    while (card.parent().length > 0) {
      const parent = card.parent();
      const parentNode = parent.get(0);
      const tag = parentNode?.tagName.toLowerCase();
      if (
        !tag ||
        ['body', 'html', 'main', 'section', 'ul', 'ol', 'header', 'nav', 'footer'].includes(tag)
      ) {
        break;
      }
      if (summaries.get(parentNode as unknown as DomNode)?.mixed) break;
      card = parent;
    }

    const title = card
      .find(
        '.card-information__text, .card__heading, .product-card__title, .product-card__name, .product-item__title, .product-item__name, .product__title, .product-title, .card-title, h2, h3, h4'
      )
      .first();
    const image = card.find('img').first();
    let name = cleanText(title.text(), 200);
    if (!name) {
      const links = card.is('a') ? card : card.find('a[href*="/products/"]');
      links.each((_j, candidate) => {
        if (!name) name = cleanText($(candidate).text(), 200);
      });
    }
    if (!name) name = cleanText(image.attr('alt'), 200);

    const priceSelectors = [
      '.price--on-sale .price-item--sale',
      '.price__regular .price-item--regular',
      '[itemprop="price"]',
      '.price-item--regular',
      '.product-card__price',
      '.product-item__price',
      '.product__price',
      '.price ins',
      '.price',
    ];
    let price: number | null = null;
    for (const selector of priceSelectors) {
      const priceEl = card.find(selector).first();
      if (!priceEl.length) continue;
      const copy = priceEl.clone();
      copy.find('s, del, .price__compare, .visually-hidden').remove();
      const money = copy.find('price-money').first();
      const text =
        copy.attr('content') || (money.length ? money.text() : copy.text());
      // Use the first price when a card displays a variant price range.
      const match = text.match(/\d+(?:[.,\u00a0\u202f]\d+)*/);
      price = parseNumericPrice(match?.[0]);
      if (price !== null) break;
    }

    let rawImage =
      image.attr('data-src') ||
      image.attr('data-lazy-src') ||
      image.attr('data-original') ||
      image.attr('src');
    if (!rawImage || rawImage.startsWith('data:')) {
      rawImage =
        (image.attr('srcset') || image.attr('data-srcset') || '')
          .split(',')[0]
          .trim()
          .split(/\s+/)[0] || undefined;
    }
    const imageUrl = resolveAbsoluteUrl(rawImage, baseUrl);
    if (!name || (price === null && !imageUrl)) return;

    products.set(handle, {
      name,
      description: null,
      brand: null,
      categoryHint: null,
      sku: null,
      productUrl: page.origin + '/products/' + handle,
      imageUrl,
      price,
      currency,
      source: 'shopify_html',
    });
  });
  return Array.from(products.values());
}

export function extractStructuredProductsFromHtml(
  html: string,
  baseUrl: string
): {
  products: ExtractedRawProduct[];
  pageImageUrls: Set<string>;
  detectedPageCurrency: string | null;
  strippedDigest: string;
} {
  const $ = cheerio.load(html);
  const pageImageUrls = new Set<string>();
  const products: ExtractedRawProduct[] = [];

  let detectedPageCurrency: string | null =
    $('meta[property="product:price:currency"]').attr('content')?.trim().toUpperCase() ||
    $('meta[property="og:price:currency"]').attr('content')?.trim().toUpperCase() ||
    $('meta[itemprop="priceCurrency"]').attr('content')?.trim().toUpperCase() ||
    null;

  if (!detectedPageCurrency) {
    const shopifyCurrencyMatch = html.match(
      /Shopify\.currency\s*=\s*\{[^}]*"active"\s*:\s*"([A-Z]{3})"/
    );
    if (shopifyCurrencyMatch) {
      detectedPageCurrency = shopifyCurrencyMatch[1];
    }
  }

  const addImg = (raw: string | undefined | null) => {
    const resolved = resolveAbsoluteUrl(raw, baseUrl);
    if (resolved) pageImageUrls.add(resolved);
  };

  $('img').each((_i, el) => {
    addImg($(el).attr('src'));
    addImg($(el).attr('data-src'));
    addImg($(el).attr('data-lazy-src'));
    addImg($(el).attr('data-original'));
    const srcset = $(el).attr('srcset') || $(el).attr('data-srcset');
    if (srcset) {
      for (const part of srcset.split(',')) {
        const candidate = part.trim().split(/\s+/)[0];
        addImg(candidate);
      }
    }
  });
  addImg($('meta[property="og:image"]').attr('content'));
  addImg($('meta[property="og:image:secure_url"]').attr('content'));
  addImg($('meta[name="twitter:image"]').attr('content'));

  $('script[type="application/ld+json"]').each((_i, el) => {
    const raw = $(el).contents().text().trim();
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw);
      const found: ExtractedRawProduct[] = [];
      walkJsonLdNode(parsed, baseUrl, found);
      for (const p of found) {
        if (p.imageUrl) pageImageUrls.add(p.imageUrl);
        if (!p.currency && detectedPageCurrency) {
          p.currency = detectedPageCurrency;
        }
        products.push(p);
      }
    } catch {
      // Malformed JSON-LD block; ignore
    }
  });

  const wooCards = $('li.product, .wc-block-grid__product, .products .product');
  if (wooCards.length > 0 && products.length < 2) {
    wooCards.each((_i, el) => {
      const card = $(el);
      const name = cleanText(
        card
          .find('.woocommerce-loop-product__title, .wc-block-grid__product-title, h2, h3')
          .first()
          .text(),
        200
      );
      if (!name) return;
      const priceText = card
        .find('.price ins .amount, .price .amount, .wc-block-grid__product-price')
        .first()
        .text();
      const imgEl = card.find('img').first();
      const imgUrl = resolveAbsoluteUrl(
        imgEl.attr('data-src') || imgEl.attr('data-lazy-src') || imgEl.attr('src'),
        baseUrl
      );
      if (imgUrl) pageImageUrls.add(imgUrl);
      const linkUrl = resolveAbsoluteUrl(
        card.find('a[href]').first().attr('href'),
        baseUrl
      );
      const sku =
        cleanText(card.find('[data-product_sku]').attr('data-product_sku'), 80) ||
        null;

      products.push({
        name,
        description: null,
        brand: null,
        categoryHint: null,
        sku,
        productUrl: linkUrl,
        imageUrl: imgUrl,
        price: parseNumericPrice(priceText),
        currency: detectedPageCurrency,
        source: 'woocommerce',
      });
    });
  }

  if (products.length === 0) {
    for (const product of extractShopifyCards(
      $,
      html,
      baseUrl,
      detectedPageCurrency
    )) {
      products.push(product);
      if (product.imageUrl) pageImageUrls.add(product.imageUrl);
    }
  }

  if (products.length === 0) {
    const ogType = ($('meta[property="og:type"]').attr('content') || '').toLowerCase();
    const ogTitle = cleanText($('meta[property="og:title"]').attr('content'), 200);
    const ogPrice = parseNumericPrice(
      $('meta[property="product:price:amount"]').attr('content') ||
        $('meta[property="og:price:amount"]').attr('content')
    );
    const ogImage = resolveAbsoluteUrl(
      $('meta[property="og:image"]').attr('content') ||
        $('meta[property="og:image:secure_url"]').attr('content'),
      baseUrl
    );
    if (ogTitle && (ogType.includes('product') || ogPrice !== null)) {
      if (ogImage) pageImageUrls.add(ogImage);
      products.push({
        name: ogTitle,
        description:
          cleanText($('meta[property="og:description"]').attr('content'), 1500) ||
          cleanText($('meta[name="description"]').attr('content'), 1500) ||
          null,
        brand:
          cleanText($('meta[property="product:brand"]').attr('content'), 120) ||
          null,
        categoryHint:
          cleanText($('meta[property="product:category"]').attr('content'), 120) ||
          null,
        sku: null,
        productUrl:
          resolveAbsoluteUrl(
            $('meta[property="og:url"]').attr('content') ||
              $('link[rel="canonical"]').attr('href'),
            baseUrl
          ) ?? baseUrl,
        imageUrl: ogImage,
        price: ogPrice,
        currency: detectedPageCurrency,
        source: 'opengraph',
      });
    }
  }

  // Prefer one image per product or element so responsive variants do not fill
  // the sample before later products are reached.
  const representativeImages = new Set<string>();
  for (const product of products) {
    if (representativeImages.size >= 80) break;
    if (product.imageUrl) representativeImages.add(product.imageUrl);
  }
  $('img').each((_i, el) => {
    const image = $(el);
    const candidates = [
      image.attr('data-src'),
      image.attr('data-lazy-src'),
      image.attr('data-original'),
      image.attr('src'),
      (image.attr('srcset') || image.attr('data-srcset') || '')
        .trim()
        .split(',')[0]
        .trim()
        .split(/\s+/)[0],
    ];
    for (const candidate of candidates) {
      const resolved = candidate ? resolveAbsoluteUrl(candidate, baseUrl) : null;
      if (resolved && pageImageUrls.has(resolved)) {
        representativeImages.add(resolved);
        break;
      }
    }
  });

  $('script, style, noscript, svg, iframe, template, nav, footer').remove();
  const title = cleanText($('title').text(), 200);
  const bodyText = cleanText($('body').text(), 24_000);
  const sampleImages: string[] = [];
  let sampleImagesLength = 0;
  // Keep whole URLs and reserve room for the page text.
  for (const image of [...representativeImages, ...pageImageUrls]) {
    if (sampleImages.length >= 80) break;
    if (sampleImages.includes(image)) continue;
    if (sampleImagesLength + image.length + 1 > 15_000) continue;
    sampleImages.push(image);
    sampleImagesLength += image.length + 1;
  }

  const digestParts = [
    'PAGE_URL: ' + baseUrl,
    title ? 'PAGE_TITLE: ' + title : '',
    detectedPageCurrency ? 'DETECTED_CURRENCY: ' + detectedPageCurrency : '',
    'PAGE_IMAGES_WHITELIST:\n' + sampleImages.join('\n'),
    'PAGE_TEXT:\n' + bodyText,
  ].filter(Boolean);

  return {
    products,
    pageImageUrls,
    detectedPageCurrency,
    strippedDigest: digestParts.join('\n\n').slice(0, 40_000),
  };
}
