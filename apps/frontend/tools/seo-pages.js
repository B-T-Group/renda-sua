/**
 * Per-route SEO content for the static HTML snapshots written at build time
 * (see prerender-seo-plugin.js). Crawlers that do not run JavaScript only see
 * this HTML, so each public page gets its own title, H1, opening definition,
 * breadcrumbs, related links and JSON-LD here.
 *
 * Copy rules: plain and specific, only facts already published on the site.
 * Buyer copy must not say "held", "protected", "you confirm before the seller
 * is paid", or anything about agent pay.
 *
 * Titles are the full rendered <title> (30-60 characters).
 */

const SITE = 'https://rendasua.com';

const LABELS = {
  '/': 'Home',
  '/items': 'Shop local products',
  '/rentals': 'Rentals',
  '/pricing': 'Pricing',
  '/for-business': 'Sell on Rendasua',
  '/become-a-delivery-agent': 'Become a delivery agent',
  '/vs/facebook-marketplace': 'Rendasua vs Facebook Marketplace',
  '/vs/coinafrique': 'Rendasua vs CoinAfrique',
  '/vs/rent-vs-buy': 'Rent instead of buying',
  '/about': 'About Rendasua',
  '/faq': 'FAQ',
  '/support': 'Support and contact',
  '/contact': 'Contact Rendasua',
  '/deals': 'Local deals',
  '/collections': 'Product collections',
  '/exports': 'Exports',
  '/exports/ca': 'Exports from Canada',
  '/exports/ca/sellers': 'Sellers exporting from Canada',
  '/blog': 'Blog',
  '/privacy': 'Privacy Policy',
  '/terms': 'Terms of Service',
};

const pages = [
  {
    path: '/',
    title: 'Local Marketplace to Buy or Rent | Rendasua',
    description:
      'Buy or rent from verified local shops and restaurants on Rendasua. Track your order on a live map and pay with Mobile Money, card, or Cash at Pickup.',
    h1: 'Own it or rent it — the local marketplace with tracked delivery.',
    definition:
      'Rendasua is a local marketplace where you can buy or rent from verified local shops and restaurants in Cameroon, Gabon, Canada, DR Congo, and Senegal, and track your delivery on a live map.',
    paragraphs: [
      'Sellers can open a storefront and get discovered beyond their WhatsApp contacts. Every business is verified before it sells, and you can request a refund within 3 days of delivery.',
    ],
    related: ['/items', '/rentals', '/pricing', '/for-business', '/become-a-delivery-agent'],
    schema: 'WebSite',
  },
  {
    path: '/items',
    title: 'Shop Local Products from Nearby Shops | Rendasua',
    description:
      'Shop live products from verified local businesses on Rendasua. Pay with Mobile Money, card, or Cash at Pickup and track delivery live.',
    h1: 'Shop local products near you',
    definition:
      'The Rendasua shop is the catalog of products listed by verified local businesses, which you can order online and follow on a live map until delivery.',
    related: ['/deals', '/collections', '/rentals', '/pricing', '/faq'],
    schema: 'CollectionPage',
  },
  {
    path: '/pricing',
    title: 'Rendasua Pricing: Free Storefront, Commission on Sales',
    description:
      'Free to join with no monthly subscription. Shops pay 7% in Africa or 12% in Canada, restaurants pay 5%, and Cash at Pickup is 0%.',
    h1: 'Free to list. Commission only when you sell.',
    definition:
      'Rendasua pricing is commission-only: businesses join for free with no subscription, keep 100% of the price they enter, and Rendasua adds a flat commission on top for the buyer.',
    paragraphs: [
      'Default commission per sale: shops and retail items 7% in Africa markets and 12% in Canada, restaurants and food 5% in all markets, and Cash at Pickup 0%.',
    ],
    related: ['/for-business', '/vs/coinafrique', '/vs/facebook-marketplace', '/faq'],
    schema: 'WebPage',
  },
  {
    path: '/for-business',
    title: 'Sell Online with a Free Local Storefront | Rendasua',
    description:
      'Sell to more local customers without a website. Storefront, payments, AI listings, delivery, and promotion on Facebook and Instagram — ready in under 5 minutes.',
    h1: 'Sell to more local customers — without building a website.',
    definition:
      'Rendasua for businesses is a free online storefront where a local shop or restaurant can list products and rentals, take payments, and get discovered beyond its WhatsApp contacts.',
    related: ['/pricing', '/vs/facebook-marketplace', '/vs/coinafrique', '/become-a-delivery-agent'],
    schema: 'WebPage',
  },
  {
    path: '/become-a-delivery-agent',
    title: 'Become a Delivery Agent and Earn Locally | Rendasua',
    description:
      'Earn money by delivering orders and by referring businesses. Join the Rendasua delivery network on your own schedule.',
    h1: 'Deliver on your schedule. Earn on your terms.',
    definition:
      'A Rendasua delivery agent is an independent courier who delivers local orders on their own schedule, with no fixed shifts and no minimum hours.',
    related: ['/for-business', '/pricing', '/faq', '/about'],
    schema: 'WebPage',
  },
  {
    path: '/rentals',
    title: 'Rent Tools, Equipment and Gear Near You | Rendasua',
    description:
      'Rent tools, equipment, vehicles, and gear from verified local hosts on Rendasua, or list your own items to earn.',
    h1: 'Rentals',
    definition:
      'The Rendasua rentals catalog is a list of tools, equipment, vehicles, and gear listed by verified local hosts that you can rent for the days you need instead of buying.',
    related: ['/vs/rent-vs-buy', '/items', '/collections', '/faq'],
    schema: 'CollectionPage',
  },
  {
    path: '/vs/facebook-marketplace',
    title: 'Rendasua vs Facebook Marketplace — Verified Local Delivery',
    description:
      'Compare Rendasua and Facebook Marketplace. Get verified storefronts, Mobile Money or card checkout, live delivery tracking, and a 3-day refund window.',
    h1: 'Rendasua vs Facebook Marketplace',
    definition:
      'Rendasua vs Facebook Marketplace compares two ways to buy and sell locally: Facebook Marketplace is built for informal chats between strangers, while Rendasua gives local shops a verified storefront, built-in payments, and tracked delivery.',
    breadcrumbs: ['/', '/vs/facebook-marketplace'],
    related: ['/vs/coinafrique', '/vs/rent-vs-buy', '/for-business', '/pricing'],
    schema: 'Article',
  },
  {
    path: '/vs/coinafrique',
    title: 'Rendasua vs CoinAfrique — Commission-Only Local Marketplace',
    description:
      'Compare Rendasua and CoinAfrique: free storefronts with commission only on completed sales, in-app checkout, and tracked delivery.',
    h1: 'Rendasua vs CoinAfrique',
    definition:
      'Rendasua vs CoinAfrique is a side-by-side comparison of CoinAfrique, a classifieds board where buyers call sellers and sellers pay upfront for visibility boosts, and Rendasua, which completes the full order with checkout, Mobile Money payouts, and tracked delivery.',
    breadcrumbs: ['/', '/vs/coinafrique'],
    related: ['/vs/facebook-marketplace', '/vs/rent-vs-buy', '/for-business', '/pricing'],
    schema: 'Article',
  },
  {
    path: '/vs/rent-vs-buy',
    title: 'Rent Instead of Buying — How Rendasua Local Rentals Work',
    description:
      'Rent tools, gear, and equipment from verified local hosts on Rendasua instead of buying, or list your own barely used items to earn.',
    h1: 'Rent instead of buying: how Rendasua rentals work',
    definition:
      'Renting instead of buying is paying only for the days you need an item, such as tools, gear, or equipment, and returning it after use instead of storing it.',
    breadcrumbs: ['/', '/vs/rent-vs-buy'],
    related: ['/rentals', '/vs/facebook-marketplace', '/vs/coinafrique', '/pricing'],
    schema: 'Article',
  },
  {
    path: '/about',
    title: 'About Rendasua — Local Buy-and-Rent Marketplace by Groupe BT',
    description:
      'Learn about Rendasua, the local buy-and-rent marketplace by Groupe BT serving Cameroon, Gabon, Canada, DR Congo, and Senegal.',
    h1: 'About Rendasua',
    definition:
      'Rendasua is a Canadian-owned company, owned by Groupe BT, founded in 2023, that first launched in Gabon to make deliveries easier and since 2025 also supports online sales and rentals.',
    paragraphs: [
      'Our teams work across Canada, Central Africa, and West Africa. Head office: B&T Canada, 3 Place Ville Marie, Montreal, Quebec, H3B 2E3.',
    ],
    related: ['/contact', '/support', '/faq', '/for-business', '/blog'],
    schema: 'AboutPage',
  },
  {
    path: '/faq',
    title: 'Rendasua FAQ — Orders, Payments, Delivery & Refunds',
    description:
      'Answers to common questions about ordering, payment methods, delivery tracking, cancellations, and refunds on Rendasua.',
    h1: 'Frequently Asked Questions',
    definition:
      'The Rendasua FAQ is the list of answers to common questions from clients, delivery agents, and businesses about orders, payments, delivery, and refunds.',
    related: ['/support', '/contact', '/pricing', '/items'],
    schema: 'WebPage',
  },
  {
    path: '/support',
    title: 'Rendasua Support and Contact — Help with Orders',
    description:
      'Contact Rendasua support by phone, email, or WhatsApp, or ask the AI assistant about delivery, payments, and pickup.',
    h1: 'Support & Help Center',
    definition:
      'Rendasua support is the help center where clients, businesses, and delivery agents can reach the team by phone, email, WhatsApp, or live chat.',
    paragraphs: [
      'Phone and WhatsApp: +1 855-648-8855. Email: support@rendasua.com.',
    ],
    related: ['/contact', '/faq', '/about', '/pricing'],
    schema: 'ContactPage',
  },
  {
    path: '/contact',
    title: 'Contact Rendasua — Phone, Email and WhatsApp Support',
    description:
      'Contact Rendasua by phone, email, or WhatsApp, or ask the AI assistant about delivery, payments, and pickup.',
    h1: 'Contact Rendasua',
    definition:
      'The Rendasua contact page is the page where clients, businesses, and delivery agents can reach the Rendasua team by phone, email, WhatsApp, or live chat.',
    paragraphs: [
      'Phone and WhatsApp: +1 855-648-8855. Email: support@rendasua.com or contact@rendasua.com.',
    ],
    related: ['/support', '/faq', '/about'],
    schema: 'ContactPage',
    sitemap: false,
  },
  {
    path: '/deals',
    title: 'Local Deals and Discounts from Nearby Shops | Rendasua',
    description:
      'Browse items with active deals and special prices from verified local businesses on Rendasua.',
    h1: 'Current Deals',
    definition:
      'The Rendasua deals page is a list of items from verified local businesses that are listed with an active discount or special price.',
    related: ['/items', '/collections', '/rentals', '/pricing'],
    schema: 'CollectionPage',
  },
  {
    path: '/collections',
    title: 'Curated Local Product Collections | Rendasua',
    description:
      'Browse curated collections of products from verified local businesses on Rendasua.',
    h1: 'Collections',
    definition:
      'A Rendasua collection is one of a set of curated groups of products from verified local businesses, such as home essentials or breakfast essentials.',
    related: ['/items', '/deals', '/rentals', '/exports'],
    schema: 'CollectionPage',
  },
  {
    path: '/exports',
    title: 'Export Products Shipped from Other Countries | Rendasua',
    description:
      'Browse products that verified sellers export from other countries on Rendasua and send interest without an account.',
    h1: 'Exports',
    definition:
      'The Rendasua exports catalog is a list of products that verified sellers ship from another country, which buyers can browse and send interest in.',
    related: ['/exports/ca', '/exports/ca/sellers', '/items', '/for-business'],
    schema: 'CollectionPage',
  },
  {
    path: '/exports/ca',
    title: 'Products Exported from Canada by Local Sellers | Rendasua',
    description:
      'Browse products that verified sellers export from Canada on Rendasua and see which markets they ship to.',
    h1: 'Exports from Canada',
    definition:
      'The Exports from Canada catalog is a list of products that verified sellers based in Canada list on Rendasua to ship to buyers in other markets.',
    breadcrumbs: ['/', '/exports', '/exports/ca'],
    related: ['/exports/ca/sellers', '/exports', '/items'],
    schema: 'CollectionPage',
  },
  {
    path: '/exports/ca/sellers',
    title: 'Sellers Exporting Products from Canada | Rendasua',
    description:
      'See the sellers who export from Canada on Rendasua, browse each export catalog, and send interest without an account.',
    h1: 'Sellers exporting from Canada',
    definition:
      'The Sellers exporting from Canada page is the list of verified businesses based in Canada that list export products on Rendasua.',
    breadcrumbs: ['/', '/exports', '/exports/ca', '/exports/ca/sellers'],
    related: ['/exports/ca', '/exports', '/for-business'],
    schema: 'CollectionPage',
  },
  {
    path: '/blog',
    title: 'Rendasua Blog: Local Shopping, Rentals and Delivery',
    description:
      'Guides and updates from Rendasua on local shopping, rentals, delivery, and selling.',
    h1: 'Blog',
    definition:
      'The Rendasua blog is the page where Rendasua publishes guides and updates on local shopping, rentals, delivery, and selling.',
    related: ['/about', '/faq', '/for-business', '/rentals'],
    schema: 'WebPage',
  },
  {
    path: '/privacy',
    title: 'Privacy Policy for Shoppers and Sellers | Rendasua',
    description:
      'Read how Rendasua collects, uses, and protects personal information for clients, businesses, and delivery agents.',
    h1: 'Privacy Policy',
    definition:
      'The Rendasua Privacy Policy is the document that explains what personal information Rendasua collects and how it is used.',
    related: ['/terms', '/about', '/support'],
    schema: 'WebPage',
  },
  {
    path: '/terms',
    title: 'Terms of Service for Orders and Rentals | Rendasua',
    description:
      'Review the Rendasua Terms of Service covering orders, local rentals, verified merchant accounts, payouts, and 3-day refund requests.',
    h1: 'Terms of Service',
    definition:
      'The Rendasua Terms of Service document is the set of rules that govern the use of the Rendasua platform by clients, businesses, and delivery agents.',
    related: ['/privacy', '/about', '/support'],
    schema: 'WebPage',
  },
];

module.exports = { SITE, LABELS, pages };
