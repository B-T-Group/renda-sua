/**
 * Writes a static HTML snapshot per public route after the SPA build, so
 * crawlers that do not execute JavaScript get each page's own title, H1,
 * opening definition, breadcrumbs, related links and JSON-LD.
 *
 * Output: <route>/index.html (for example dist/apps/frontend/about/index.html);
 * the homepage snapshot replaces index.html.
 *
 * NOTE: Amplify currently rewrites every extensionless path to /index.html
 * with a 200 rule, which runs even when a matching file exists. The snapshots
 * are only served once hosting serves existing files first (see PR notes).
 */
const { SITE, LABELS, pages } = require('./seo-pages');

const START = '<!--seo-fallback:start-->';
const END = '<!--seo-fallback:end-->';

const escapeHtml = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const escapeJson = (obj) => JSON.stringify(obj).replace(/</g, '\\u003c');

// Host split: marketing pages are canonical on rendasua.com, public app pages
// (shop, rentals, deals, collections, exports) on app.rendasua.com.
const APP_SITE = 'https://app.rendasua.com';
const APP_PAGE_PREFIXES = ['/items', '/rentals', '/deals', '/collections', '/exports', '/foods', '/stores', '/store/'];

function urlFor(p) {
  const isAppPage = APP_PAGE_PREFIXES.some((prefix) => p === prefix || p.startsWith(prefix.endsWith('/') ? prefix : prefix + '/'));
  const site = isAppPage ? APP_SITE : SITE;
  return p === '/' ? site + '/' : site + p;
}

function breadcrumbsFor(page) {
  if (page.path === '/') return [];
  return page.breadcrumbs || ['/', page.path];
}

function structuredDataFor(page) {
  const url = urlFor(page.path);
  const base = { '@context': 'https://schema.org' };
  const publisher = {
    '@type': 'Organization',
    name: 'Rendasua',
    url: SITE,
    logo: SITE + '/apple-touch-icon.png',
  };
  let main;
  if (page.schema === 'Article') {
    main = {
      ...base,
      '@type': 'Article',
      headline: page.h1,
      description: page.description,
      url,
      mainEntityOfPage: url,
      author: publisher,
      publisher,
      // Same dates as the Article JSON-LD the comparison pages set in React.
      datePublished: page.datePublished || '2026-12-27',
      dateModified: page.dateModified || '2026-12-27',
      inLanguage: 'en',
    };
  } else if (page.schema === 'WebSite') {
    main = {
      ...base,
      '@type': 'WebSite',
      name: 'Rendasua',
      url,
      description: page.definition,
      publisher,
      inLanguage: 'en',
    };
  } else {
    main = {
      ...base,
      '@type': page.schema || 'WebPage',
      name: page.title,
      description: page.description,
      url,
      isPartOf: { '@type': 'WebSite', name: 'Rendasua', url: SITE + '/' },
      inLanguage: 'en',
    };
  }
  const crumbs = breadcrumbsFor(page);
  if (crumbs.length === 0) return [main];
  return [
    main,
    {
      ...base,
      '@type': 'BreadcrumbList',
      itemListElement: crumbs.map((p, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: LABELS[p] || p,
        item: urlFor(p),
      })),
    },
  ];
}

function link(p, text) {
  return '<a href="' + escapeHtml(p) + '">' + escapeHtml(text) + '</a>';
}

const FOOTER_LINKS = [
  '/', '/items', '/rentals', '/pricing', '/for-business', '/become-a-delivery-agent',
  '/deals', '/collections', '/exports', '/exports/ca', '/exports/ca/sellers',
  '/vs/facebook-marketplace', '/vs/coinafrique', '/vs/rent-vs-buy',
  '/blog', '/faq', '/about', '/support', '/contact',
  '/privacy', '/terms',
];

function fallbackHtml(page) {
  const crumbs = breadcrumbsFor(page);
  const related = (page.related || []).filter((p) => p !== page.path);
  const out = [];
  out.push(START);
  // The root index.html is also the SPA fallback for other routes. Don't show
  // visitors another page's content while the app loads; crawlers still read it.
  out.push('<style>html[data-seo-other-page] #seo-fallback{display:none}</style>');
  out.push(
    '<script>(function(){var p=location.pathname;if(p.length>1&&p.charAt(p.length-1)==="/")p=p.slice(0,-1);' +
      'if(p!==' + escapeJson(page.path) + ')document.documentElement.setAttribute("data-seo-other-page","");})();</script>'
  );
  out.push('<div id="seo-fallback" style="max-width:960px;margin:0 auto;padding:24px 16px;font-family:Inter,system-ui,-apple-system,sans-serif;color:#0F172A;line-height:1.5">');
  if (crumbs.length) {
    out.push('<nav aria-label="Breadcrumb"><ol style="list-style:none;padding:0;margin:0;display:flex;gap:8px;flex-wrap:wrap">');
    crumbs.forEach((p, i) => {
      const last = i === crumbs.length - 1;
      const label = escapeHtml(LABELS[p] || p);
      out.push('<li>' + (last ? '<span aria-current="page">' + label + '</span>' : link(p, LABELS[p] || p)) + (last ? '' : ' /') + '</li>');
    });
    out.push('</ol></nav>');
  }
  out.push('<h1>' + escapeHtml(page.h1) + '</h1>');
  out.push('<p>' + escapeHtml(page.definition) + '</p>');
  for (const para of page.paragraphs || []) out.push('<p>' + escapeHtml(para) + '</p>');
  if (related.length) {
    out.push('<nav aria-label="Related pages"><h2>Related pages</h2><ul>');
    for (const p of related) out.push('<li>' + link(p, LABELS[p] || p) + '</li>');
    out.push('</ul></nav>');
  }
  out.push('<footer><nav aria-label="Site links"><ul style="list-style:none;padding:0;display:flex;gap:12px;flex-wrap:wrap">');
  for (const p of FOOTER_LINKS) {
    if (p === page.path) continue;
    out.push('<li>' + link(p, LABELS[p] || p) + '</li>');
  }
  out.push('<li><a href="mailto:support@rendasua.com">Email Rendasua support</a></li>');
  out.push('</ul></nav></footer>');
  out.push('</div>');
  out.push(END);
  return out.join('\n');
}

function setMeta(html, attr, name, content) {
  const re = new RegExp('<meta\\s+' + attr + '="' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"\\s+content="[^"]*"\\s*/?>');
  if (!re.test(html)) throw new Error('SEO snapshot: meta ' + name + ' not found in index.html');
  return html.replace(re, '<meta ' + attr + '="' + name + '" content="' + escapeHtml(content) + '" />');
}

function renderPage(indexHtml, page) {
  let html = indexHtml;
  const url = urlFor(page.path);
  html = html.replace(/<title>[^<]*<\/title>/, '<title>' + escapeHtml(page.title) + '</title>');
  html = setMeta(html, 'name', 'description', page.description);
  html = setMeta(html, 'property', 'og:title', page.title);
  html = setMeta(html, 'property', 'og:description', page.description);
  html = setMeta(html, 'property', 'og:url', url);
  html = setMeta(html, 'property', 'twitter:title', page.title);
  html = setMeta(html, 'property', 'twitter:description', page.description);
  html = setMeta(html, 'property', 'twitter:url', url);
  html = html.replace(/<link rel="canonical" href="[^"]*"\s*\/?>/, '<link rel="canonical" href="' + escapeHtml(url) + '" />');

  const ld = structuredDataFor(page)
    .map((d) => '<script type="application/ld+json" data-seo-snapshot="true" data-seo-path="' + escapeHtml(page.path) + '">' + escapeJson(d) + '</script>')
    .join('\n    ');
  html = html.replace('</head>', '  ' + ld + '\n  </head>');

  const block = fallbackHtml(page);
  const s = html.indexOf(START);
  const e = html.indexOf(END);
  if (s !== -1 && e !== -1) {
    html = html.slice(0, s) + block + html.slice(e + END.length);
  } else if (html.includes('<div id="root"></div>')) {
    html = html.replace('<div id="root"></div>', '<div id="root">\n' + block + '\n    </div>');
  } else {
    throw new Error('SEO snapshot: <div id="root"></div> not found in index.html');
  }
  return html;
}

function outputName(p) {
  return p === '/' ? 'index.html' : p.replace(/^\//, '') + '/index.html';
}

function validate(page) {
  const len = page.title.length;
  if (len < 30 || len > 60) {
    throw new Error('SEO snapshot title for ' + page.path + ' is ' + len + ' chars (want 30-60): ' + page.title);
  }
  if (!/\bis\b/.test(page.definition)) {
    throw new Error('SEO snapshot definition for ' + page.path + ' must contain "is"');
  }
}

// Static 404 document served by the hosting catch-all with status 404.
// Keeps the app scripts so React boots and renders the in-app NotFoundPage.
function render404(indexHtml) {
  let html = indexHtml;
  html = html.replace(/<title>[^<]*<\/title>/, '<title>Page not found \u2014 Rendasua</title>');
  html = html.replace(/<link rel="canonical" href="[^"]*"\s*\/?>/, '');
  const robots = '<meta name="robots" content="noindex, nofollow" />';
  if (/<meta\s+name="robots"/.test(html)) {
    html = html.replace(/<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/, robots);
  } else {
    html = html.replace('</head>', '  ' + robots + '\n  </head>');
  }
  const body =
    START +
    '<div id="seo-fallback" style="max-width:640px;margin:0 auto;padding:64px 16px;text-align:center;font-family:Inter,system-ui,-apple-system,sans-serif;color:#0F172A;line-height:1.5">' +
    '<p style="font-weight:700;letter-spacing:0.12em;margin:0">404</p>' +
    '<h1>Page not found</h1>' +
    '<p>That link does not match a page on Rendasua. Use the links below to browse local items, rentals, or pricing.</p>' +
    '<p lang="fr"><strong>Page introuvable.</strong> Ce lien ne correspond \u00e0 aucune page sur Rendasua.</p>' +
    '<nav aria-label="Helpful links"><a href="/">Go to homepage</a> \u00b7 <a href="/items">Browse Items</a> \u00b7 <a href="/pricing">Pricing</a> \u00b7 <a href="/support">Support</a></nav>' +
    '</div>' +
    END;
  const s = html.indexOf(START);
  const e = html.indexOf(END);
  if (s !== -1 && e !== -1) {
    html = html.slice(0, s) + body + html.slice(e + END.length);
  } else if (html.includes('<div id="root"></div>')) {
    html = html.replace('<div id="root"></div>', '<div id="root">\n' + body + '\n    </div>');
  } else {
    throw new Error('SEO 404: <div id="root"></div> not found in index.html');
  }
  return html;
}

class PrerenderSeoPlugin {
  apply(compiler) {
    const { Compilation, sources } = compiler.webpack;
    compiler.hooks.thisCompilation.tap('PrerenderSeoPlugin', (compilation) => {
      compilation.hooks.processAssets.tap(
        { name: 'PrerenderSeoPlugin', stage: Compilation.PROCESS_ASSETS_STAGE_SUMMARIZE },
        () => {
          const asset = compilation.getAsset('index.html');
          if (!asset) return;
          const indexHtml = asset.source.source().toString();
          const titles = new Set();
          for (const page of pages) {
            validate(page);
            if (titles.has(page.title)) throw new Error('Duplicate SEO snapshot title: ' + page.title);
            titles.add(page.title);
            const html = renderPage(indexHtml, page);
            const name = outputName(page.path);
            if (compilation.getAsset(name)) compilation.updateAsset(name, new sources.RawSource(html));
            else compilation.emitAsset(name, new sources.RawSource(html));
          }
          // Allow direct visits and refreshes on the location settings page.
          // This route is not covered by an existing hosting rewrite.
          const locationSettingsName = outputName('/business/location-settings');
          if (!compilation.getAsset(locationSettingsName)) {
            let shell = indexHtml;
            const start = shell.indexOf(START);
            const end = shell.indexOf(END);
            if (start >= 0 && end >= start) {
              shell = shell.slice(0, start) + shell.slice(end + END.length);
            }
            shell = shell.replace(/<meta\s+name="robots"[^>]*>/, '<meta name="robots" content="noindex, nofollow" />');
            shell = shell.replace(/<link rel="canonical"[^>]*>/, '');
            compilation.emitAsset(locationSettingsName, new sources.RawSource(shell));
          }

          const notFound = new sources.RawSource(render404(indexHtml));
          if (compilation.getAsset('404.html')) compilation.updateAsset('404.html', notFound);
          else compilation.emitAsset('404.html', notFound);
        }
      );
    });
  }
}

module.exports = { PrerenderSeoPlugin, renderPage, render404, pages, START, END };
