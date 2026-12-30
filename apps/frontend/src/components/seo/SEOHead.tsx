import { canonicalOriginForPath } from '../../utils/siteHosts';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

export interface SEOHeadProps {
  title?: string;
  description?: string;
  keywords?: string;
  image?: string;
  url?: string;
  type?: 'website' | 'article' | 'product';
  structuredData?: object | object[];
  noindex?: boolean;
  canonical?: string;
}

const SEO_HEAD_STRUCTURED_DATA_ID = 'seo-head-structured-data';

function seoLocaleFromLanguage(lng: string | undefined): {
  htmlLang: string;
  language: string;
  ogLocale: string;
} {
  const code = lng?.split(/[-_]/)[0]?.toLowerCase();
  if (code === 'fr') {
    return { htmlLang: 'fr', language: 'French', ogLocale: 'fr_FR' };
  }
  return { htmlLang: 'en', language: 'English', ogLocale: 'en_US' };
}

const SEOHead: React.FC<SEOHeadProps> = ({
  title = 'Rendasua — Local Marketplace to Buy or Rent with Tracked Delivery',
  description = 'Buy or rent from verified local shops and restaurants on Rendasua. Track your order on a live map and pay with Mobile Money, card, or Cash at Pickup.',
  keywords = 'local marketplace, buy locally, rent locally, tracked delivery, mobile money shopping, Rendasua',
  image = 'https://rendasua.com/og-image.jpg',
  url,
  type = 'website',
  structuredData,
  noindex = false,
  canonical,
}) => {
  const { i18n } = useTranslation();
  const normalizedPathname =
    typeof window !== 'undefined' ? window.location.pathname : '/';
  // Host split: marketing pages are canonical on rendasua.com, app pages on app.rendasua.com.
  url = url || canonicalOriginForPath(normalizedPathname);
  const fullUrl = canonical || `${url}${normalizedPathname}`;
  const fullImageUrl = image.startsWith('http') ? image : `${url}${image}`;
  const { htmlLang, language, ogLocale } = seoLocaleFromLanguage(i18n.language);

  useEffect(() => {
    document.title = title;
    document.documentElement.lang = htmlLang;

    const updateMetaTag = (name: string, content: string, property = false) => {
      const selector = property
        ? `meta[property="${name}"]`
        : `meta[name="${name}"]`;
      let meta = document.querySelector(selector) as HTMLMetaElement;

      if (!meta) {
        meta = document.createElement('meta');
        if (property) {
          meta.setAttribute('property', name);
        } else {
          meta.setAttribute('name', name);
        }
        document.head.appendChild(meta);
      }

      meta.setAttribute('content', content);
    };

    updateMetaTag('description', description);
    updateMetaTag('keywords', keywords);
    updateMetaTag('author', 'Rendasua');
    updateMetaTag('robots', noindex ? 'noindex, nofollow' : 'index, follow');
    updateMetaTag('language', language);

    updateMetaTag('og:title', title, true);
    updateMetaTag('og:description', description, true);
    updateMetaTag('og:image', fullImageUrl, true);
    updateMetaTag('og:url', fullUrl, true);
    updateMetaTag('og:type', type, true);
    updateMetaTag('og:site_name', 'Rendasua', true);
    updateMetaTag('og:locale', ogLocale, true);

    updateMetaTag('twitter:card', 'summary_large_image');
    updateMetaTag('twitter:title', title);
    updateMetaTag('twitter:description', description);
    updateMetaTag('twitter:image', fullImageUrl);
    updateMetaTag('twitter:url', fullUrl);

    let canonicalLink = document.querySelector(
      'link[rel="canonical"]'
    ) as HTMLLinkElement;
    if (!canonicalLink) {
      canonicalLink = document.createElement('link');
      canonicalLink.setAttribute('rel', 'canonical');
      document.head.appendChild(canonicalLink);
    }
    canonicalLink.setAttribute('href', fullUrl);

    // Replace build-time snapshot markup when the app supplies its own, or
    // when the visitor navigates to a different page.
    document
      .querySelectorAll('script[data-seo-snapshot="true"]')
      .forEach((el) => {
        const current =
          window.location.pathname.replace(/\/+$/, '') || '/';
        if (structuredData || el.getAttribute('data-seo-path') !== current) {
          el.remove();
        }
      });
    const existingDynamic = document.getElementById(SEO_HEAD_STRUCTURED_DATA_ID);
    if (structuredData) {
      const script = existingDynamic || document.createElement('script');
      script.id = SEO_HEAD_STRUCTURED_DATA_ID;
      script.setAttribute('type', 'application/ld+json');
      script.textContent = JSON.stringify(structuredData).replace(/</g, '\\u003c');
      if (!existingDynamic) {
        document.head.appendChild(script);
      }
    } else if (existingDynamic) {
      existingDynamic.remove();
    }

    return () => {
      // Next page updates meta tags on mount.
    };
  }, [
    title,
    description,
    keywords,
    fullImageUrl,
    fullUrl,
    type,
    structuredData,
    noindex,
    htmlLang,
    language,
    ogLocale,
  ]);

  return null;
};

export default SEOHead;
