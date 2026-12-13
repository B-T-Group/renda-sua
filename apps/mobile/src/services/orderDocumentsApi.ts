import { Linking } from 'react-native';
import { apiRequest } from './apiClient';
import { fetchUploadViewUrl } from './uploadsApi';

type GenerateResponse = { success?: boolean; uploadRecord?: { id?: string } | null; message?: string };

async function openGenerated(path: string): Promise<boolean> {
  const res = await apiRequest<GenerateResponse>(path, { method: 'POST' });
  const uploadId = res.uploadRecord?.id;
  if (!uploadId) return false;
  const url = await fetchUploadViewUrl(uploadId);
  if (!url) return false;
  await Linking.openURL(url);
  return true;
}

/** Client: builds the itemized PDF receipt for an order and opens it. */
export function openOrderReceipt(orderId: string): Promise<boolean> {
  return openGenerated(`/pdf/receipts/${encodeURIComponent(orderId)}`);
}

/** Business: builds the per-order statement PDF and opens it. */
export function openOrderStatement(orderId: string, lang: 'en' | 'fr'): Promise<boolean> {
  return openGenerated(`/pdf/statements/${encodeURIComponent(orderId)}?lang=${lang}`);
}
