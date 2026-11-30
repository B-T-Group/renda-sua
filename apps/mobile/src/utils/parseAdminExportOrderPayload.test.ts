import { describe, expect, it } from 'vitest';
import { parseAdminExportOrderPayload } from './parseAdminExportOrderPayload';

describe('parseAdminExportOrderPayload', () => {
  it('returns the export order id from the admin export push', () => {
    expect(
      parseAdminExportOrderPayload({
        type: 'admin_export_order_submitted',
        exportOrderId: ' eo-1 ',
        bcNumber: 'BC-CM-2026-000034',
        url: '/admin/export-orders/eo-1',
      })
    ).toBe('eo-1');
  });

  it('falls back to the admin url when the id is missing', () => {
    expect(
      parseAdminExportOrderPayload({
        type: 'admin_export_order_submitted',
        url: '/admin/export-orders/eo-2',
      })
    ).toBe('eo-2');
  });

  it('ignores other pushes and empty payloads', () => {
    expect(parseAdminExportOrderPayload(undefined)).toBeNull();
    expect(
      parseAdminExportOrderPayload({ type: 'admin_order_risk', orderId: 'o-1' })
    ).toBeNull();
    expect(
      parseAdminExportOrderPayload({ type: 'admin_export_order_submitted' })
    ).toBeNull();
  });
});
