import { HttpException, HttpStatus, Injectable, Logger , Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import * as fs from 'fs';
import * as Mustache from 'mustache';
import * as path from 'path';
import {
  MERCHANT_AGREEMENT_VERSION,
  merchantAgreementTemplateForVersion,
} from '../agreements/merchant-agreement.constants';
import {
  getDefaultItemCommissionPercent,
  getDefaultRestaurantCommissionPercent,
} from '../commissions/business-account-type';
import { CommissionConfigService } from '../commissions/commission-config.service';
import { Configuration } from '../config/configuration';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import {
  GET_ORDER_FOR_RECEIPT,
  GET_ORDER_FOR_SHIPPING_LABEL,
} from '../orders/orders.queries';
import { UploadService } from '../services/upload.service';
import { generateBarcodeDataUrl } from './barcode.util';
import {
  buildBusinessStatementView,
  buildClientReceiptView,
  ReceiptLang,
  ReceiptOrderInput,
} from './receipt-view.util';
import {
  httpExceptionFromPdfEndpointError,
  httpExceptionFromPdfStoreError,
} from './pdf-endpoint-error.util';
import {
  OrderReceiptData,
  PdfEndpointRequest,
  PdfEndpointResponse,
} from './types/receipt.types';
import type {
  OrderShippingLabelData,
  ShippingLabelTemplateData,
} from './types/shipping-label.types';

@Injectable()
export class PdfService {
  private readonly logger = new Logger(PdfService.name);

  constructor(
    private readonly configService: ConfigService<Configuration>,
    private readonly hasuraSystemService: HasuraSystemService,
    private readonly uploadService: UploadService,
    @Optional() private readonly commissionConfigService?: CommissionConfigService
  ) {}

  /**
   * Generate a receipt PDF for a completed order
   * @param orderId Order ID
   * @param userId User ID (client who placed the order)
   * @returns Promise with upload record details
   */
  async generateReceipt(orderId: string, userId: string): Promise<any> {
    try {
      this.logger.log(`Generating receipt for order ${orderId}`);

      // 1. Get order details
      const orderData = await this.getOrderDetailsForReceipt(orderId);
      if (!orderData) {
        throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
      }

      // 2. Generate HTML from template
      const html = await this.generateReceiptHtml(orderData);

      // 3. Convert HTML to PDF using PDFEndpoint
      const pdfBuffer = await this.convertHtmlToPdf(html);

      // 4. Upload PDF to S3 and save to user_uploads
      const uploadRecord = await this.uploadReceiptToS3(
        pdfBuffer,
        orderData.order_number,
        userId
      );

      this.logger.log(`Receipt generated successfully for order ${orderId}`);
      return uploadRecord;
    } catch (error: any) {
      this.logger.error(
        `Failed to generate receipt for order ${orderId}: ${error.message}`
      );
      throw error;
    }
  }

  /**
   * Fetch order details needed for receipt generation
   * @param orderId Order ID
   * @returns Promise with order data
   */
  private async getOrderDetailsForReceipt(
    orderId: string
  ): Promise<OrderReceiptData | null> {
    try {
      const result = await this.hasuraSystemService.executeQuery(
        GET_ORDER_FOR_RECEIPT,
        {
          orderId,
        }
      );

      return result.orders_by_pk;
    } catch (error: any) {
      this.logger.error(`Failed to fetch order details: ${error.message}`);
      throw error;
    }
  }

  /**
   * Generate HTML receipt from template
   * @param orderData Order data
   * @returns Promise with HTML string
   */
  private async generateReceiptHtml(
    orderData: OrderReceiptData
  ): Promise<string> {
    try {
      // Read template file
      const templatePath = path.join(
        __dirname,
        'templates',
        'order-receipt.html'
      );
      const template = fs.readFileSync(templatePath, 'utf8');

      // Brand-blue itemized receipt (net pricing): taxes on items vs taxes on Rendasua fees.
      const view = buildClientReceiptView(
        orderData as unknown as ReceiptOrderInput,
        this.rendasuaTaxNumbers(),
        this.langOf(orderData.client?.user?.preferred_language)
      );
      return Mustache.render(template, { ...view, logo: this.logoDataUri() });
    } catch (error: any) {
      this.logger.error(`Failed to generate HTML: ${error.message}`);
      throw error;
    }
  }

  /** Rendasua's GST/QST numbers (config; empty until set, then the line is omitted). */
  private rendasuaTaxNumbers(): { gst: string | null; qst: string | null } {
    const stripe = this.configService.get('stripe' as never) as
      | { gstNumber?: string; qstNumber?: string }
      | undefined;
    return { gst: stripe?.gstNumber?.trim() || null, qst: stripe?.qstNumber?.trim() || null };
  }

  private langOf(value: string | null | undefined): ReceiptLang {
    return String(value || '').toLowerCase().startsWith('fr') ? 'fr' : 'en';
  }

  private logoCache: string | null = null;
  private logoDataUri(): string {
    if (this.logoCache == null) {
      try {
        const file = fs.readFileSync(path.join(__dirname, 'templates', 'rendasua-logo-blue.png'));
        this.logoCache = 'data:image/png;base64,' + file.toString('base64');
      } catch {
        this.logoCache = '';
      }
    }
    return this.logoCache;
  }

  /**
   * Per-order business statement PDF: item cost (the business's price), item tax, payout.
   * Saved to the business owner's documents.
   */
  async generateBusinessStatement(
    orderId: string,
    userId: string,
    lang?: string | null
  ): Promise<{ id: string; file_name?: string }> {
    const orderData = await this.getOrderDetailsForReceipt(orderId);
    if (!orderData) {
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    }
    const template = fs.readFileSync(
      path.join(__dirname, 'templates', 'business-statement.html'),
      'utf8'
    );
    const view = buildBusinessStatementView(
      orderData as unknown as ReceiptOrderInput,
      this.langOf(lang ?? (orderData as any).business?.user?.preferred_language)
    );
    const html = Mustache.render(template, { ...view, logo: this.logoDataUri() });
    return this.generateHtmlPdf({
      html,
      fileName: `statement-${orderData.order_number}.pdf`,
      documentTypeName: 'order_receipt',
      userId,
      note: `Statement for order ${orderData.order_number}`,
      persona: 'business',
    });
  }

  /**
   * Call PDFEndpoint /v1/convert and return PDF as Buffer.
   * Supports both url-based response (data.url) and legacy base64 (pdf).
   */
  private async callPdfEndpoint(
    requestData: PdfEndpointRequest
  ): Promise<Buffer> {
    try {
      const response = await this.postPdfEndpoint(requestData);
      return await this.bufferFromPdfResponse(response);
    } catch (error: any) {
      this.logger.error(`PDFEndpoint convert failed: ${error?.message}`);
      throw httpExceptionFromPdfEndpointError(error);
    }
  }

  /**
   * Call PDFEndpoint /v1/convert and return the PDF URL only (no fetch).
   * Use for shipping labels so the frontend can load and print via URL.
   */
  private async callPdfEndpointForUrl(
    requestData: PdfEndpointRequest
  ): Promise<string> {
    try {
      const response = await this.postPdfEndpoint(requestData);
      if (response.data?.url) return response.data.url;
      throw new HttpException(
        'PDF generation failed: no URL in response',
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    } catch (error: any) {
      this.logger.error(`PDFEndpoint convert URL failed: ${error?.message}`);
      throw httpExceptionFromPdfEndpointError(error);
    }
  }

  private async postPdfEndpoint(
    requestData: PdfEndpointRequest
  ): Promise<PdfEndpointResponse> {
    const pdfConfig = this.requirePdfConfig();
    const response = await axios.post<PdfEndpointResponse>(
      'https://api.pdfendpoint.com/v1/convert',
      requestData,
      this.pdfEndpointRequestConfig(pdfConfig.apiToken)
    );
    if (!response.data?.success) {
      throw new HttpException(
        `PDF generation failed: ${response.data?.error || 'Unknown error'}`,
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
    return response.data;
  }

  private pdfEndpointRequestConfig(apiToken: string) {
    return {
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'Content-Type': 'application/json',
      },
      timeout: 30000,
    };
  }

  private async bufferFromPdfResponse(
    body: PdfEndpointResponse
  ): Promise<Buffer> {
    if (body.data?.url) {
      const fileRes = await axios.get<ArrayBuffer>(body.data.url, {
        responseType: 'arraybuffer',
        timeout: 30000,
      });
      return Buffer.from(fileRes.data);
    }
    if (body.pdf) return Buffer.from(body.pdf, 'base64');
    throw new HttpException(
      'PDF generation failed: no PDF data or URL in response',
      HttpStatus.INTERNAL_SERVER_ERROR
    );
  }

  private requirePdfConfig() {
    const pdfConfig = this.configService.get('pdfEndpoint');
    if (!pdfConfig?.apiToken) {
      throw new HttpException(
        'PDFEndpoint API token not configured',
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
    return pdfConfig;
  }

  /**
   * Fetch PDF from a URL (e.g. stored label URL or PDFEndpoint) and return as Buffer.
   */
  async fetchPdfFromUrl(url: string): Promise<Buffer> {
    try {
      const res = await axios.get<ArrayBuffer>(url, {
        responseType: 'arraybuffer',
        timeout: 30000,
      });
      return Buffer.from(res.data);
    } catch (error: any) {
      throw httpExceptionFromPdfEndpointError(error);
    }
  }

  /**
   * Convert HTML to PDF using PDFEndpoint API
   * @param html HTML string
   * @returns Promise with PDF buffer
   */
  private async convertHtmlToPdf(html: string): Promise<Buffer> {
    const pdfConfig = this.requirePdfConfig();
    return this.callPdfEndpoint({
      html,
      sandbox: pdfConfig.sandbox,
      options: {
        format: 'A4',
        margin: { top: '20mm', right: '20mm', bottom: '20mm', left: '20mm' },
        orientation: 'portrait',
      },
    });
  }

  /**
   * Upload PDF to S3 and save record to user_uploads table
   * @param pdfBuffer PDF buffer
   * @param orderNumber Human-readable order number (not UUID)
   * @param userId User ID
   * @returns Promise with upload record
   */
  private async uploadReceiptToS3(
    pdfBuffer: Buffer,
    orderNumber: string,
    userId: string
  ): Promise<any> {
    try {
      const fileName = `receipt-${orderNumber}.pdf`;
      const contentType = 'application/pdf';
      const fileSize = pdfBuffer.length;

      // Generate upload URL and save to user_uploads
      const uploadData = {
        document_type_id: 23, // order_receipt document type
        file_name: fileName,
        content_type: contentType,
        file_size: fileSize,
        note: `Receipt for order ${orderNumber}`,
      };

      // Receipts belong to the client who placed the order, even when receipt
      // generation is triggered by another party (agent delivery, business
      // pickup confirmation, payment callbacks).
      const uploadResult = await this.uploadService.generateUploadUrl(
        uploadData,
        { userId, persona: 'client' }
      );

      // Upload PDF to S3 using presigned URL
      await axios.put(uploadResult.presigned_url, pdfBuffer, {
        headers: {
          'Content-Type': contentType,
        },
        timeout: 30000, // 30 second timeout
      });

      this.logger.log(`PDF uploaded to S3: ${fileName}`);
      return uploadResult.upload_record;
    } catch (error: any) {
      this.logger.error(`Failed to upload PDF to S3: ${error.message}`);
      throw new HttpException(
        'Failed to upload receipt',
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  /**
   * Render arbitrary HTML to PDF, upload to S3, return user_uploads row.
   */
  async generateHtmlPdf(params: {
    html: string;
    fileName: string;
    documentTypeName: string;
    userId: string;
    note?: string;
    persona?: 'client' | 'business' | 'agent';
  }): Promise<{ id: string; file_name?: string }> {
    const pdfBuffer = await this.convertHtmlToPdf(params.html);
    const documentTypeId = await this.getDocumentTypeId(params.documentTypeName);
    const uploadResult = await this.uploadService.generateUploadUrl(
      {
        document_type_id: documentTypeId,
        file_name: params.fileName,
        content_type: 'application/pdf',
        file_size: pdfBuffer.length,
        note: params.note ?? params.fileName,
      },
      { userId: params.userId, persona: params.persona ?? 'client' }
    );
    try {
      await axios.put(uploadResult.presigned_url, pdfBuffer, {
        headers: { 'Content-Type': 'application/pdf' },
        timeout: 30000,
      });
    } catch (error: any) {
      throw httpExceptionFromPdfStoreError(error);
    }
    return { id: uploadResult.upload_record.id, file_name: params.fileName };
  }

  async generateMerchantAgreementPdf(params: {
    locale: string;
    businessName: string;
    signerLegalName: string;
    signerEmail: string;
    agreementVersion: string;
    acceptedAt: string;
    signatureBase64?: string;
    countryCode?: string | null;
    ownerUserId?: string;
  }): Promise<{ id: string }> {
    const lang = params.locale?.startsWith('fr') ? 'fr' : 'en';
    const templatePath = path.join(
      __dirname,
      '..',
      'agreements',
      `${merchantAgreementTemplateForVersion(params.agreementVersion)}.${lang}.html`
    );
    const template = fs.readFileSync(templatePath, 'utf8');
    let signatureImageUrl: string | undefined;
    if (params.signatureBase64?.trim()) {
      const raw = params.signatureBase64.trim();
      signatureImageUrl = raw.startsWith('data:')
        ? raw
        : `data:image/png;base64,${raw}`;
    }
    const rates = this.commissionConfigService
      ? await this.commissionConfigService.getRatesForCountry(params.countryCode)
      : {
          itemPercent: getDefaultItemCommissionPercent(params.countryCode),
          restaurantPercent: getDefaultRestaurantCommissionPercent(),
        };
    const html = Mustache.render(template, {
      ...params,
      agreementVersion: params.agreementVersion || MERCHANT_AGREEMENT_VERSION,
      signatureImageUrl,
      itemCommission: rates.itemPercent,
      restaurantCommission: rates.restaurantPercent,
    });
    const pdfBuffer = await this.convertHtmlToPdf(html);
    const docTypeId = await this.getDocumentTypeId('rendasua_contract_agreement');
    const fileName = `merchant-agreement-${Date.now()}.pdf`;
    const uploadResult = await this.uploadService.generateUploadUrl(
      {
        document_type_id: docTypeId,
        file_name: fileName,
        content_type: 'application/pdf',
        file_size: pdfBuffer.length,
        note: `Merchant agreement ${params.agreementVersion}`,
      },
      params.ownerUserId
        ? { userId: params.ownerUserId, persona: 'business' }
        : undefined
    );
    try {
      await axios.put(uploadResult.presigned_url, pdfBuffer, {
        headers: { 'Content-Type': 'application/pdf' },
        timeout: 30000,
      });
    } catch (error: any) {
      this.logger.error(`Agreement PDF upload failed: ${error?.message}`);
      throw httpExceptionFromPdfStoreError(error);
    }
    return { id: uploadResult.upload_record.id };
  }

  private async getDocumentTypeId(name: string): Promise<number> {
    const result = await this.hasuraSystemService.executeQuery<{
      document_types: Array<{ id: number }>;
    }>(
      `query DocType($name: String!) {
        document_types(where: { name: { _eq: $name } }, limit: 1) { id }
      }`,
      { name }
    );
    const id = result.document_types?.[0]?.id;
    if (!id) {
      throw new HttpException(
        `Document type ${name} not found`,
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
    return id;
  }

  /**
   * Format address object into readable string
   * @param address Address object
   * @returns Formatted address string
   */
  private formatAddress(address: any): string {
    if (!address) return '';

    const parts = [
      address.address_line_1,
      address.address_line_2,
      address.city,
      address.state,
      address.postal_code,
      address.country,
    ].filter(Boolean);

    return parts.join(', ');
  }

  /**
   * Fetch order details for shipping label generation
   */
  private async getOrderDetailsForShippingLabel(
    orderId: string
  ): Promise<OrderShippingLabelData | null> {
    try {
      const result = await this.hasuraSystemService.executeQuery(
        GET_ORDER_FOR_SHIPPING_LABEL,
        { orderId }
      );
      return result.orders_by_pk;
    } catch (error: any) {
      this.logger.error(
        `Failed to fetch order for shipping label: ${error.message}`
      );
      throw error;
    }
  }

  /**
   * Build scheduled delivery time string from windows or fallbacks
   */
  private buildScheduledDeliveryTime(
    order: OrderShippingLabelData
  ): string {
    const win = order.delivery_time_windows?.find((w) => w.is_confirmed);
    if (win) {
      const d = win.preferred_date;
      const start = win.time_slot_start;
      const end = win.time_slot_end;
      const slotName = win.slot?.slot_name;
      if (slotName) return `${d} ${slotName}`;
      return `${d} ${start}–${end}`;
    }
    if (order.preferred_delivery_time) {
      return new Date(order.preferred_delivery_time).toLocaleString();
    }
    if (order.estimated_delivery_time) {
      return new Date(order.estimated_delivery_time).toLocaleString();
    }
    if ((order as any).fulfillment_timing === 'asap' && (order as any).promised_fulfill_by) {
      return `ASAP by ${new Date((order as any).promised_fulfill_by).toLocaleString()}`;
    }
    return '—';
  }

  /**
   * Generate HTML for a single shipping label from template data
   */
  private async generateShippingLabelHtml(
    data: ShippingLabelTemplateData
  ): Promise<string> {
    const templatePath = path.join(
      __dirname,
      'templates',
      'shipping-label.html'
    );
    const template = fs.readFileSync(templatePath, 'utf8');
    return Mustache.render(template, data);
  }

  /**
   * Convert label HTML to PDF (A6 layout). Uses @page { size: A6; margin: 0 } in HTML.
   * PDFEndpoint format A6, zero margin; content fills the page.
   */
  private async convertHtmlToPdfForLabel(html: string): Promise<Buffer> {
    const pdfConfig = this.requirePdfConfig();
    return this.callPdfEndpoint({
      html,
      sandbox: pdfConfig.sandbox,
      options: {
        format: 'A6',
        margin: { top: '0', right: '0', bottom: '0', left: '0' },
        orientation: 'portrait',
      },
    });
  }

  /**
   * Convert label HTML to PDF and return the PDF URL (no buffer fetch).
   * Uses A6 format, zero margin; content fills the page.
   */
  private async convertHtmlToPdfForLabelUrl(html: string): Promise<string> {
    const pdfConfig = this.requirePdfConfig();
    return this.callPdfEndpointForUrl({
      html,
      sandbox: pdfConfig.sandbox,
      options: {
        format: 'A6',
        margin: { top: '0', right: '0', bottom: '0', left: '0' },
        orientation: 'portrait',
      },
    });
  }

  /**
   * Generate a shipping label PDF for a single order (4×6).
   * @param orderId Order ID
   * @param layout Label layout; only 4x6 supported (a4-2up/a4-4up rejected by controller)
   */
  async generateShippingLabel(
    orderId: string,
    layout: '4x6' | 'a4-2up' | 'a4-4up' = '4x6'
  ): Promise<Buffer> {
    if (layout !== '4x6') {
      throw new HttpException(
        `Unsupported layout "${layout}". Only 4x6 is supported.`,
        HttpStatus.BAD_REQUEST
      );
    }
    const order = await this.getOrderDetailsForShippingLabel(orderId);
    if (!order) {
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    }
    const templateData = await this.buildLabelTemplateData(order);
    const html = await this.generateShippingLabelHtml(templateData);
    return this.convertHtmlToPdfForLabel(html);
  }

  /**
   * Generate a shipping label PDF URL for a single order (4×6).
   * Returns the PDFEndpoint URL for frontend print.
   */
  async generateShippingLabelUrl(
    orderId: string,
    layout: '4x6' | 'a4-2up' | 'a4-4up' = '4x6'
  ): Promise<string> {
    if (layout !== '4x6') {
      throw new HttpException(
        `Unsupported layout "${layout}". Only 4x6 is supported.`,
        HttpStatus.BAD_REQUEST
      );
    }
    const order = await this.getOrderDetailsForShippingLabel(orderId);
    if (!order) {
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    }
    const templateData = await this.buildLabelTemplateData(order);
    const html = await this.generateShippingLabelHtml(templateData);
    return this.convertHtmlToPdfForLabelUrl(html);
  }

  /**
   * Build template data for one order (shared by single and batch).
   */
  private async buildLabelTemplateData(
    order: OrderShippingLabelData
  ): Promise<ShippingLabelTemplateData> {
    const barcodeDataUrl = await generateBarcodeDataUrl(order.order_number);
    const businessAddress = this.formatAddress(
      order.business_location?.address
    );
    return {
      orderNumber: order.order_number,
      businessName: order.business.name,
      businessAddress,
      businessLocationName: order.business_location?.name ?? '',
      recipientName: `${order.client.user.first_name} ${order.client.user.last_name}`.trim(),
      recipientPhone: order.client.user.phone_number ?? '',
      deliveryAddress: this.formatAddress(order.delivery_address),
      scheduledDeliveryTime: this.buildScheduledDeliveryTime(order),
      fastDelivery: !!order.requires_fast_delivery,
      specialInstructions: order.special_instructions ?? undefined,
      orderItems: order.order_items.map((item) => {
        const parts: string[] = [];
        const it = item.item;
        if (it?.weight != null) {
          parts.push(
            it.weight_unit
              ? `${it.weight} ${it.weight_unit}`
              : String(it.weight)
          );
        }
        if (it?.dimensions) parts.push(it.dimensions);
        return {
          itemName: item.item_name,
          quantity: item.quantity,
          itemMeta: parts.join(' · '),
        };
      }),
      barcodeDataUrl,
    };
  }

}
