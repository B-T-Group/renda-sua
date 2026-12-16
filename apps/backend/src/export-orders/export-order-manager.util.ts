import { HttpException, HttpStatus } from '@nestjs/common';
import type { HasuraUserService } from '../hasura/hasura-user.service';
import type { ExportOrdersTransitionService } from './export-orders-transition.service';
import type { ExportOrderRow } from './export-orders.types';

/** Who may run the export pipeline steps: platform admins, or the selling business on its own orders. */
export type ExportOrderManagerRole = 'admin' | 'business';

export interface ExportOrderManager {
  userId: string;
  role: ExportOrderManagerRole;
  order: ExportOrderRow;
}

/**
 * Loads the order and the caller. Admin routes are already guarded by
 * EXPORT_REVIEW, so 'admin' only needs a signed-in user. 'business' callers
 * must own the selling business on the order: 404 when the order does not
 * exist, 403 when it belongs to another business.
 */
export async function resolveExportOrderManager(
  hasuraUser: Pick<HasuraUserService, 'getUser'>,
  transitions: Pick<ExportOrdersTransitionService, 'getOrder'>,
  orderId: string,
  role: ExportOrderManagerRole
): Promise<ExportOrderManager> {
  const user = await hasuraUser.getUser();
  const order = await transitions.getOrder(orderId);
  if (role === 'business') {
    const businessId = user.business?.id;
    if (!businessId || businessId !== order.business_id) {
      throw new HttpException('Forbidden', HttpStatus.FORBIDDEN);
    }
  }
  return { userId: user.id, role, order };
}
