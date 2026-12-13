import { GET_ORDERS } from './orders.queries';

// The business order card shows item tax and the GST/QST or HST label for orders placed
// before net pricing, so the list (GET /orders and GET /delegate/orders) must carry both.
describe('GET_ORDERS business card tax fields', () => {
  const query = String(GET_ORDERS);
  const top = query.split('client {')[0];

  it.each(['tax_breakdown', 'tax_jurisdiction', 'pricing_version', 'merchant_items_subtotal', 'item_tax_amount', 'business_net_total', 'items_tax_exempt'])(
    'selects %s on the order itself',
    (field) => {
      expect(top).toMatch(new RegExp('\\n\\s+' + field + '\\n'));
    }
  );
});
