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
      'https://store.example.com/collections/summer/products.json?limit=50'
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
  it('extracts unique Shopify product cards with current prices and images', () => {
    const html = `<html><head>
      <script>Shopify.currency = {"active":"EUR","rate":"1.0"};</script>
      <script type="application/ld+json">{"@type":"Organization","name":"Shop"}</script>
      <meta property="og:type" content="website">
      <meta property="og:title" content="Shop homepage">
    </head><body>
      <ul>
        <li><div class="card-wrapper">
          <a href="/collections/sets/products/brightening-set"><span class="visually-hidden">Brightening Set</span></a>
          <img src="//shop.example.com/cdn/shop/set.jpg" alt="Brightening Set">
          <a class="card-information__text" href="/collections/sets/products/brightening-set">Brightening Set</a>
          <div class="price price--on-sale">
            <div class="price__sale">
              <s class="price-item price-item--regular">€179,99</s>
              <span class="price-item price-item--sale"><price-money>€173,90</price-money></span>
            </div>
          </div>
        </div></li>
        <li><div class="card-wrapper">
          <a href="/products/face-serum"><img src="data:image/gif;base64,AAAA" data-src="/serum.jpg" alt="Face Serum"></a>
          <h3 class="card__heading"><a href="/products/face-serum">Face Serum</a></h3>
          <div class="price"><div class="price__regular">
            <span class="price-item price-item--regular"><price-money>€9,90</price-money><price-money>€396,00</price-money></span>
          </div></div>
        </div></li>
        <li><div class="card-wrapper">
          <a class="card-information__text" href="/products/brightening-set">Brightening Set</a>
        </div></li>
      </ul>
      <footer><a href="/products/footer-item"><img src="/footer.jpg" alt="Footer item"></a></footer>
      <a href="https://other.example.com/products/external"><img src="/external.jpg" alt="External item"></a>
    </body></html>`;

    const result = extractStructuredProductsFromHtml(
      html,
      'https://shop.example.com/'
    );
    expect(result.products).toHaveLength(2);
    expect(result.products[0]).toMatchObject({
      name: 'Brightening Set',
      price: 173.9,
      currency: 'EUR',
      imageUrl: 'https://shop.example.com/cdn/shop/set.jpg',
      productUrl: 'https://shop.example.com/products/brightening-set',
      source: 'shopify_html',
    });
    expect(result.products[1]).toMatchObject({
      name: 'Face Serum',
      price: 9.9,
      currency: 'EUR',
      imageUrl: 'https://shop.example.com/serum.jpg',
      productUrl: 'https://shop.example.com/products/face-serum',
    });
    expect(
      result.pageImageUrls.has('https://shop.example.com/cdn/shop/set.jpg')
    ).toBe(true);

    const productPage = html.replace(
      '<meta property="og:type" content="website">',
      '<meta property="og:type" content="product">'
    );
    const single = extractStructuredProductsFromHtml(
      productPage,
      'https://shop.example.com/products/main-product'
    );
    expect(single.products).toHaveLength(1);
    expect(single.products[0].source).toBe('opengraph');
  });
  it('includes 40 product images and text beyond the previous AI input limits', () => {
    const items = Array.from({ length: 40 }, (_, i) =>
      '<div><img src="https://cdn.example.com/item-' + i + '.jpg" srcset="' +
      'https://cdn.example.com/item-' + i + '-200.jpg 200w, ' +
      'https://cdn.example.com/item-' + i + '-400.jpg 400w"></div>'
    ).join('');
    const html =
      '<html><body>' + items +
      '<p>' + 'catalog '.repeat(2000) + 'FinalUniqueProductMarker</p>' +
      '</body></html>';
    const result = extractStructuredProductsFromHtml(
      html,
      'https://shop.example.com/catalog'
    );
    for (let i = 0; i < 40; i++) {
      expect(result.strippedDigest).toContain(
        'https://cdn.example.com/item-' + i + '.jpg'
      );
    }
    expect(result.strippedDigest).toContain('FinalUniqueProductMarker');
  });
});
