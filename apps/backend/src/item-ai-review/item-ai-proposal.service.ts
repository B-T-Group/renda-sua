import { HttpException, HttpStatus, Injectable, Optional } from '@nestjs/common';
import {
  assertProductTitleLength,
  shortenProductTitle,
} from '../common/product-title';
import { RepresentativeCompensationService } from '../representative-compensation/representative-compensation.service';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { HasuraUserService } from '../hasura/hasura-user.service';
import { ItemActivationValidationService } from '../image-validation/item-activation-validation.service';
import { MerchantLifecycleService } from '../merchant-lifecycle/merchant-lifecycle.service';
import { isActivePersona } from '../users/persona.util';
import { ItemAiReviewService } from './item-ai-review.service';
import * as Q from './item-ai-review.queries';
import { AcceptAiProposalDto } from './dto/item-ai-review.dto';
import { buildAiProposalView } from './item-ai-proposal-view';
import { dropIdenticalSuggestion } from './strip-identical-copy-suggestions';

@Injectable()
export class ItemAiProposalService {
  constructor(
    private readonly hasuraSystem: HasuraSystemService,
    private readonly hasuraUser: HasuraUserService,
    private readonly reviewService: ItemAiReviewService,
    private readonly activationValidation: ItemActivationValidationService,
    private readonly merchantLifecycleService: MerchantLifecycleService,
    @Optional()
    private readonly representativeCompensationService?: RepresentativeCompensationService
  ) {}

  async getProposal(itemId: string) {
    await this.assertBusinessOwnsItem(itemId);
    const data = await this.loadProposal(itemId);
    const item = data.items_by_pk;
    const rawReview = data.item_ai_reviews?.[0] ?? null;
    const review = this.isPendingProposal(item, rawReview) ? rawReview : null;
    const currentPrice = item?.price;
    const view = review
      ? buildAiProposalView(
          review,
          currentPrice == null ? null : Number(currentPrice)
        )
      : null;
    return {
      item: data.items_by_pk,
      // Older stored proposals may carry a "suggested" title/description that
      // is identical to the current copy; never return those as suggestions.
      proposal: view
        ? {
            ...view,
            proposed_title: dropIdenticalSuggestion(
              view.proposed_title as string | null | undefined,
              data.items_by_pk?.name
            ),
            proposed_description: dropIdenticalSuggestion(
              view.proposed_description as string | null | undefined,
              data.items_by_pk?.description
            ),
          }
        : null,
    };
  }

  async acceptProposal(itemId: string, dto: AcceptAiProposalDto) {
    const businessId = await this.requireBusinessId();
    const data = await this.loadProposal(itemId);
    const item = data.items_by_pk;
    const review = data.item_ai_reviews?.[0] ?? null;
    this.assertProposalActionable(item, review);
    this.assertOwned(item, businessId);
    const appliedAny = await this.applyAcceptedCopy(item, review, dto);
    const resolution: 'accepted' | 'dismissed' = appliedAny
      ? 'accepted'
      : 'dismissed';
    if (item.moderation_status === 'proposal_pending') {
      await this.activationValidation.assertItemCanActivateAsSystem(itemId);
      await this.markApproved(itemId);
      await this.resolveSuggestions(review.id, resolution);
      await this.merchantLifecycleService.recompute(
        businessId,
        'item_ai_proposal_accepted'
      );
      void this.representativeCompensationService?.evaluateForBusinessSafe(
        businessId
      );
    } else {
      await this.resolveSuggestions(review.id, resolution);
    }
    return { success: true };
  }

  async declineProposal(itemId: string) {
    const businessId = await this.requireBusinessId();
    const data = await this.loadProposal(itemId);
    const item = data.items_by_pk;
    const review = data.item_ai_reviews?.[0] ?? null;
    this.assertProposalActionable(item, review);
    this.assertOwned(item, businessId);
    await this.resolveSuggestions(review.id, 'dismissed');
    if (item.moderation_status === 'proposal_pending') {
      await this.hasuraSystem.executeMutation(Q.RESET_ITEM_PENDING, {
        id: itemId,
      });
      await this.reviewService.requestReview(itemId);
    }
    return { success: true };
  }

  private async loadProposal(itemId: string) {
    return this.hasuraSystem.executeQuery<{
      items_by_pk: any | null;
      item_ai_reviews: any[];
    }>(Q.GET_AI_PROPOSAL_FOR_ITEM, { itemId });
  }

  private isPendingProposal(item: any, review: any): boolean {
    if (!item || !review) return false;
    if (review.suggestion_resolution === 'pending') {
      return (
        item.moderation_status === 'approved' ||
        item.moderation_status === 'proposal_pending'
      );
    }
    return (
      item.moderation_status === 'proposal_pending' &&
      review.suggestion_resolution == null
    );
  }

  private assertProposalActionable(item: any, review: any): void {
    if (!item) {
      throw new HttpException('Item not found', HttpStatus.NOT_FOUND);
    }
    if (item.moderation_status === 'proposal_pending' && !review) {
      throw new HttpException('No AI proposal found', HttpStatus.NOT_FOUND);
    }
    if (!this.isPendingProposal(item, review)) {
      throw new HttpException(
        'Item does not have a pending AI proposal',
        HttpStatus.BAD_REQUEST
      );
    }
  }

  private async resolveSuggestions(
    reviewId: string,
    resolution: 'accepted' | 'dismissed'
  ): Promise<void> {
    await this.hasuraSystem.executeMutation(Q.RESOLVE_AI_REVIEW_SUGGESTIONS, {
      id: reviewId,
      resolution,
      resolvedAt: new Date().toISOString(),
    });
  }

  private assertOwned(item: any, businessId: string): void {
    if (item.business_id !== businessId) {
      throw new HttpException('Forbidden', HttpStatus.FORBIDDEN);
    }
  }

  private async assertBusinessOwnsItem(itemId: string): Promise<void> {
    const businessId = await this.requireBusinessId();
    const data = await this.loadProposal(itemId);
    if (!data.items_by_pk) {
      throw new HttpException('Item not found', HttpStatus.NOT_FOUND);
    }
    this.assertOwned(data.items_by_pk, businessId);
  }

  private async requireBusinessId(): Promise<string> {
    const user = await this.hasuraUser.getUser();
    if (!isActivePersona(user, 'business') || !user.business?.id) {
      throw new HttpException('Business profile required', HttpStatus.FORBIDDEN);
    }
    return user.business.id;
  }

  private async applyAcceptedCopy(
    item: { id: string; price?: number | string | null },
    review: any,
    dto: AcceptAiProposalDto
  ): Promise<boolean> {
    const _set: Record<string, string | number> = {};
    if (dto.applyTitle !== false) {
      // A title the seller typed is validated (400 when over the limit); the
      // stored AI proposal may pre-date the limit, so it is shortened instead.
      assertProductTitleLength(dto.title);
      const stored = review.proposed_title?.trim();
      const name =
        dto.title !== undefined && dto.title !== null
          ? dto.title.trim()
          : stored
          ? shortenProductTitle(stored)
          : undefined;
      if (name) _set.name = name;
    }
    if (dto.applyDescription !== false) {
      const description = (
        dto.description ?? review.proposed_description
      )?.trim();
      if (description) _set.description = description;
    }
    const price = this.resolveAcceptedPrice(review, dto);
    if (price != null) _set.price = price;
    if (!Object.keys(_set).length) return false;
    await this.hasuraSystem.executeMutation(Q.UPDATE_ITEM_COPY, {
      id: item.id,
      _set,
    });
    if (price != null) await this.syncInventoryPrice(item, price);
    return true;
  }

  /** The catalog shows the stock rows' selling price, so keep those that mirrored the old price in step. */
  private async syncInventoryPrice(
    item: { id: string; price?: number | string | null },
    newPrice: number
  ): Promise<void> {
    const oldPrice = item.price == null ? null : Number(item.price);
    if (oldPrice == null || !Number.isFinite(oldPrice) || oldPrice === newPrice) {
      return;
    }
    await this.hasuraSystem.executeMutation(Q.SYNC_INVENTORY_PRICE_FOR_ITEM, {
      itemId: item.id,
      oldPrice,
      newPrice,
    });
  }

  /** The price only changes when the seller explicitly asks for it. */
  private resolveAcceptedPrice(
    review: any,
    dto: AcceptAiProposalDto
  ): number | null {
    if (dto.applyPrice !== true) return null;
    const raw = dto.price ?? buildAiProposalView(review, null).proposed_price;
    if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) {
      throw new HttpException(
        {
          success: false,
          error: 'PRICE_REQUIRED',
          message: 'A valid price is required to change the price',
        },
        HttpStatus.BAD_REQUEST
      );
    }
    return raw;
  }

  private async markApproved(itemId: string): Promise<void> {
    const now = new Date().toISOString();
    await this.hasuraSystem.executeMutation(Q.APPLY_ITEM_MODERATION, {
      id: itemId,
      status: 'approved',
      isActive: true,
      moderatedAt: now,
      moderatorId: null,
      source: 'business_accept',
      aiReviewedAt: now,
    });
  }
}
