import {
  clearAssistantPageContext,
  setAssistantPageContext,
} from './assistantPageContext';
import { buildAssistantContextFromPath } from './buildAssistantContext';

describe('buildAssistantContextFromPath', () => {
  afterEach(() => {
    clearAssistantPageContext();
  });

  it('builds item_detail from the path and merges the loaded name', () => {
    setAssistantPageContext({
      type: 'item_detail',
      inventoryId: 'abc',
      itemName: 'Blue Widget',
    });
    expect(buildAssistantContextFromPath('/items/abc')).toEqual({
      type: 'item_detail',
      inventoryId: 'abc',
      itemName: 'Blue Widget',
    });
  });

  it('builds rental_listing from /rentals/:id', () => {
    setAssistantPageContext({
      type: 'rental_listing',
      listingId: 'listing-1',
      listingName: 'City bike',
    });
    expect(buildAssistantContextFromPath('/rentals/listing-1')).toEqual({
      type: 'rental_listing',
      listingId: 'listing-1',
      listingName: 'City bike',
    });
  });

  it('builds order_detail with status and number from the page overlay', () => {
    setAssistantPageContext({
      type: 'order_detail',
      orderId: 'ord-1',
      orderNumber: 'RDS-1',
      orderStatus: 'out_for_delivery',
    });
    expect(buildAssistantContextFromPath('/orders/ord-1')).toEqual({
      type: 'order_detail',
      orderId: 'ord-1',
      orderNumber: 'RDS-1',
      orderStatus: 'out_for_delivery',
    });
  });
});
