import { Injectable } from '@nestjs/common';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { isUuid } from '../common/uuid.util';

export type ProductReel = {
  id: string;
  caption: string | null;
  video_url: string;
  thumbnail_url: string | null;
  duration_ms: number | null;
  width: number | null;
  height: number | null;
  business: { id: string; name: string };
};

const INVENTORY_SUBJECT_QUERY = `query ProductReelInventory($id: uuid!) {
  business_inventory_by_pk(id: $id) {
    item_id
    business_location { business_id }
  }
}`;

const PRODUCT_REEL_QUERY = `query ProductReel($where: reels_bool_exp!) {
  reels(where: $where, order_by: [{ published_at: desc }, { created_at: desc }], limit: 1) {
    id caption video_url thumbnail_url duration_ms width height
    business { id name }
  }
}`;

const BLOCKED_QUERY = `query ProductReelBlock($userId: uuid!, $businessId: uuid!) {
  business_blocks(
    where: { blocker_user_id: { _eq: $userId }, business_id: { _eq: $businessId } }
    limit: 1
  ) { business_id }
}`;

type InventorySubject = {
  item_id: string;
  business_location: { business_id: string } | null;
};

/**
 * Resolves the single live reel a shopper can watch from a product page.
 * Uses the same visibility rules as the public reels feed: approved, ready,
 * active (not hidden by the seller), not deleted, and with a playable video.
 */
@Injectable()
export class ProductReelService {
  constructor(private readonly hasura: HasuraSystemService) {}

  async getForInventory(
    inventoryItemId: string,
    userId?: string | null
  ): Promise<ProductReel | null> {
    if (!isUuid(inventoryItemId)) return null;
    const subject = await this.loadSubject(inventoryItemId);
    if (!subject) return null;
    if (userId && (await this.isBlocked(userId, subject.businessId))) {
      return null;
    }
    const result = await this.hasura.executeQuery<{ reels: ProductReel[] }>(
      PRODUCT_REEL_QUERY,
      { where: this.where(subject) }
    );
    return result.reels?.[0] ?? null;
  }

  private where(subject: { itemId: string; businessId: string }) {
    return {
      subject_type: { _eq: 'item' },
      subject_id: { _eq: subject.itemId },
      business_id: { _eq: subject.businessId },
      moderation_status: { _eq: 'approved' },
      processing_status: { _eq: 'ready' },
      is_active: { _eq: true },
      video_url: { _is_null: false },
      deleted_at: { _is_null: true },
    };
  }

  private async loadSubject(
    inventoryItemId: string
  ): Promise<{ itemId: string; businessId: string } | null> {
    const res = await this.hasura.executeQuery<{
      business_inventory_by_pk: InventorySubject | null;
    }>(INVENTORY_SUBJECT_QUERY, { id: inventoryItemId });
    const row = res.business_inventory_by_pk;
    const businessId = row?.business_location?.business_id;
    if (!row?.item_id || !businessId) return null;
    return { itemId: row.item_id, businessId };
  }

  private async isBlocked(userId: string, businessId: string): Promise<boolean> {
    if (!isUuid(userId)) return false;
    const res = await this.hasura.executeQuery<{
      business_blocks: Array<{ business_id: string }>;
    }>(BLOCKED_QUERY, { userId, businessId });
    return (res.business_blocks?.length ?? 0) > 0;
  }
}
