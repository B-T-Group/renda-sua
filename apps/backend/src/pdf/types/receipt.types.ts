export interface OrderReceiptData {
  id: string;
  order_number: string;
  created_at: string;
  updated_at: string;
  current_status: string;
  subtotal: number;
  base_delivery_fee: number;
  per_km_delivery_fee: number;
  tax_amount: number;
  service_fee?: number;
  tax_jurisdiction?: { state?: string; country?: string } | null;
  tax_breakdown?: Record<string, unknown> | null;
  tax_snapshot?: {
    status: string;
    total_including_tax: number;
    captured_total_including_tax: number | null;
  } | null;
  total_amount: number;
  currency: string;
  payment_status: string;
  client: {
    user_id: string;
    user: {
      first_name: string;
      last_name: string;
      email: string;
      preferred_language?: string | null;
    };
  };
  business: {
    user_id: string;
    name: string;
  };
  business_location: {
    id: string;
    name: string;
    address: {
      address_line_1: string;
      address_line_2?: string;
      city: string;
      state: string;
      postal_code: string;
      country: string;
    };
  };
  assigned_agent?: {
    user_id: string;
    user: {
      first_name: string;
      last_name: string;
    };
  };
  delivery_address: {
    address_line_1: string;
    address_line_2?: string;
    city: string;
    state: string;
    postal_code: string;
    country: string;
  };
  order_items: Array<{
    id: string;
    quantity: number;
    unit_price: number;
    total_price: number;
    item_name: string;
  }>;
}

export interface ReceiptTemplateData {
  orderNumber: string;
  orderDate: string;
  completionDate: string;
  clientName: string;
  deliveryAddress: string;
  businessName: string;
  businessLocation: string;
  agentName?: string;
  orderItems: Array<{
    itemName: string;
    quantity: number;
    unitPrice: number;
    totalPrice: number;
  }>;
  subtotal: number;
  baseDeliveryFee: number;
  perKmDeliveryFee: number;
  taxAmount: number;
  serviceFee?: number;
  taxJurisdiction?: string;
  totalAmount: number;
  currency: string;
  paymentStatus: string;
  currentYear: number;
}

export interface PdfGenerationOptions {
  format: 'A4' | 'A6' | 'Letter' | '4x6';
  margin: {
    top: string;
    right: string;
    bottom: string;
    left: string;
  };
  orientation: 'portrait' | 'landscape';
  /** Custom page size (e.g. '4in', '6in'). See https://pdfendpoint.com/docs */
  page_width?: string;
  page_height?: string;
}

export interface PdfEndpointRequest {
  html: string;
  sandbox: boolean;
  options: PdfGenerationOptions;
}

export interface PdfEndpointResponse {
  success: boolean;
  /** Legacy: base64 PDF (when API returns inline pdf) */
  pdf?: string;
  /** Current API: PDF stored at URL */
  data?: {
    url: string;
    file_size: number;
    page_count: number;
    expires_after: string;
    filename: string;
  };
  error?: string;
}
