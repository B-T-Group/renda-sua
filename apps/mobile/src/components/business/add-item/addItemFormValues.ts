/** Everything the merchant can set on the "Looks right?" card. */
export interface AiReviewFormValues {
  name: string;
  description: string;
  categoryName: string;
  subCategoryName: string;
  brandName: string;
  price: string;
  quantity: string;
  locationId: string;
  isUsed: boolean;
  initialDepositEnabled: boolean;
  initialDepositPercent: string;
  payAtPickupEnabled: boolean;
  shippingEnabled: boolean;
  shippingPrice: string;
}
