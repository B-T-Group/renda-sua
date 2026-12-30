import { canonicalOriginForPath } from '../utils/siteHosts';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { SEOHeadProps } from '../components/seo';

export interface PageSEOConfig {
  title?: string;
  description?: string;
  keywords?: string;
  image?: string;
  type?: 'website' | 'article' | 'product';
  noindex?: boolean;
  canonical?: string;
  structuredData?: object | object[];
}

export const useSEO = (config: PageSEOConfig = {}): SEOHeadProps => {
  const { t } = useTranslation();
  const location = useLocation();

  const defaultSEO = useMemo(() => {
    const pathname = location.pathname;

    switch (pathname) {
      case '/':
        return {
          title: t(
            'seo.home.title',
            'Rendasua — Local Marketplace to Buy or Rent with Tracked Delivery'
          ),
          description: t(
            'seo.home.description',
            'Buy or rent from verified local shops and restaurants on Rendasua. Track your order on a live map and pay with Mobile Money, card, or Cash at Pickup.'
          ),
          keywords: t(
            'seo.home.keywords',
            'local marketplace, buy locally, rent locally, tracked delivery, mobile money shopping, Rendasua'
          ),
          type: 'website' as const,
        };

      case '/pricing':
        return {
          title: t('seo.pricing.title', 'Rendasua Pricing — Free Storefront, Commission Only on Sales'),
          description: t(
            'seo.pricing.description',
            'Free to join with no monthly subscription. Shops pay 7% in Africa or 12% in Canada, restaurants pay 5%, and Cash at Pickup is 0%.'
          ),
          keywords: t('seo.pricing.keywords', 'Rendasua pricing, marketplace commission, free online store, Africa marketplace fees'),
          type: 'website' as const,
        };

      case '/dashboard':
        return {
          title: t('seo.dashboard.title', 'Dashboard - Rendasua'),
          description: t(
            'seo.dashboard.description',
            'Manage your Rendasua account, orders, storefront listings, and payouts in one place.'
          ),
          keywords: t('seo.dashboard.keywords', 'dashboard, Rendasua'),
          type: 'website' as const,
          noindex: true,
        };

      case '/agent-dashboard':
        return {
          title: t('seo.agent-dashboard.title', 'Agent Dashboard - Rendasua'),
          description: t(
            'seo.agent-dashboard.description',
            'Accept local delivery jobs, track your earnings, and manage referrals on Rendasua.'
          ),
          keywords: t('seo.agent-dashboard.keywords', 'agent dashboard, delivery earnings, Rendasua'),
          type: 'website' as const,
          noindex: true,
        };

      case '/business-dashboard':
        return {
          title: t('seo.business-dashboard.title', 'Business Dashboard - Rendasua'),
          description: t(
            'seo.business-dashboard.description',
            'Manage your local storefront inventory, incoming orders, and automatic payouts on Rendasua.'
          ),
          keywords: t('seo.business-dashboard.keywords', 'business dashboard, storefront management, Rendasua'),
          type: 'website' as const,
          noindex: true,
        };

      case '/profile':
        return {
          title: t('seo.profile.title', 'Profile - Rendasua'),
          description: t(
            'seo.profile.description',
            'Manage your Rendasua profile, delivery addresses, and notification preferences.'
          ),
          keywords: t('seo.profile.keywords', 'profile, account settings, Rendasua'),
          type: 'website' as const,
          noindex: true,
        };

      case '/client-orders':
        return {
          title: t('seo.client-orders.title', 'My Orders - Rendasua'),
          description: t(
            'seo.client-orders.description',
            'Track your Rendasua orders on a live map, confirm receipt in the app, and view order history.'
          ),
          keywords: t('seo.client-orders.keywords', 'track my order, order history, Rendasua'),
          type: 'website' as const,
          noindex: true,
        };

      default:
        if (pathname.startsWith('/business/items/') || pathname.startsWith('/items/')) {
          return {
            title: t('seo.item.title', 'Local Product Listing — Rendasua'),
            description: t(
              'seo.item.description',
              'View product details, live local pricing, and tracked delivery options from verified businesses on Rendasua.'
            ),
            keywords: t('seo.item.keywords', 'local product, buy locally, tracked delivery, Rendasua'),
            type: 'product' as const,
          };
        }

        return {
          title: t(
            'seo.default.title',
            'Rendasua — Local Marketplace to Buy or Rent with Tracked Delivery'
          ),
          description: t(
            'seo.default.description',
            'Buy or rent from verified local shops and restaurants on Rendasua. Track your order on a live map until you confirm receipt in the app.'
          ),
          keywords: t('seo.default.keywords', 'local marketplace, buy locally, rent locally, Rendasua'),
          type: 'website' as const,
        };
    }
  }, [location.pathname, t]);

  return useMemo(
    () => ({
      ...defaultSEO,
      ...config,
      url: 'https://rendasua.com',
      canonical:
        config.canonical || `${canonicalOriginForPath(location.pathname)}${location.pathname}`,
      image: config.image || 'https://rendasua.com/og-image.jpg',
    }),
    [defaultSEO, config, location.pathname]
  );
};

export default useSEO;
