import {
  extractStructuredProductsFromHtml,
  getShopifyJsonUrl,
  parseShopifyProductsJson,
} from './product-extractor.util';

describe('product-extractor.util', () => {
  it('extracts JSON-LD ItemList products and whitelists page images', () => {
    const html = `<!doctype html><html><head>
      <script type="application/ld+json">
      {
        "@context": "https://schema.org",
        "@type": "ItemList",
        "itemListElement": [
          {
            "@type": "ListItem",
            "item": {
              "@type": "Product",
              "name": "Leather Tote Bag",
              "description": "Handcrafted full-grain leather tote.",
              "sku": "TOTE-001",
              "brand": { "@type": "Brand", "name": "Atelier Douala" },
              "image": "https://cdn.example.com/tote.jpg",
              "url": "/products/leather-tote",
              "offers": { "@type": "Offer", "price": "35000", "priceCurrency": "XAF" }
            }
          }
        ]
      }
      </script>
    </head><body><img src="/assets/logo.png" /><img src="data:image/png;base64,AAA" /></body></html>`;

    const res = extractStructuredProductsFromHtml(html, 'https://shop.example.com/collections/bags');
    expect(res.products).toHaveLength(1);
    expect(res.products[0]).toMatchObject({
      name: 'Leather Tote Bag',
      brand: 'Atelier Douala',
      sku: 'TOTE-001',
      price: 35000,
      currency: 'XAF',
      imageUrl: 'https://cdn.example.com/tote.jpg',
      productUrl: 'https://shop.example.com/products/leather-tote',
      source: 'json_ld',
    });
    expect(res.pageImageUrls.has('https://cdn.example.com/tote.jpg')).toBe(true);
    expect(res.pageImageUrls.has('https://shop.example.com/assets/logo.png')).toBe(true);
    expect(Array.from(res.pageImageUrls).some((u) => u.startsWith('data:'))).toBe(false);
  });

  it('extracts WooCommerce product cards', () => {
    const html = `<html><head><meta property="product:price:currency" content="CAD" /></head><body>
      <ul class="products">
        <li class="product">
          <a href="/product/espresso-mug"><img src="/img/mug.jpg" /><h2 class="woocommerce-loop-product__title">Ceramic Espresso Mug</h2></a>
          <span class="price"><span class="amount">$18.50</span></span>
        </li>
        <li class="product">
          <a href="/product/coffee-beans"><img src="/img/beans.jpg" /><h2 class="woocommerce-loop-product__title">Arabica Coffee Beans</h2></a>
          <span class="price"><span class="amount">$24.00</span></span>
        </li>
      </ul></body></html>`;

    const res = extractStructuredProductsFromHtml(html, 'https://roaster.example.com/shop');
    expect(res.products).toHaveLength(2);
    expect(res.products[0]).toMatchObject({
      name: 'Ceramic Espresso Mug',
      price: 18.5,
      currency: 'CAD',
      imageUrl: 'https://roaster.example.com/img/mug.jpg',
      source: 'woocommerce',
    });
  });

  it('builds single-page Shopify JSON URLs and parses products', () => {
    expect(getShopifyJsonUrl('https://store.example.com/products/blue-shirt')).toBe(
      'https://store.example.com/products/blue-shirt.json'
    );
    expect(getShopifyJsonUrl('https://store.example.com/collections/summer')).toBe(
      'https://store.example.com/collections/summer/products.json?limit=25'
    );
    expect(getShopifyJsonUrl('https://store.example.com/about')).toBeNull();

    const parsed = parseShopifyProductsJson(
      {
        products: [
          {
            title: 'Linen Shirt',
            handle: 'linen-shirt',
            vendor: 'Maison Sol',
            product_type: 'Shirts',
            body_html: '<p>Breathable linen.</p>',
            variants: [{ sku: 'LIN-1', price: '45.00' }],
            images: [{ src: 'https://cdn.shopify.com/linen.jpg' }],
          },
        ],
      },
      'https://store.example.com/collections/summer',
      'USD'
    );
    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toMatchObject({
      name: 'Linen Shirt',
      brand: 'Maison Sol',
      sku: 'LIN-1',
      price: 45,
      currency: 'USD',
      imageUrl: 'https://cdn.shopify.com/linen.jpg',
      source: 'shopify_json',
    });
  });
});
