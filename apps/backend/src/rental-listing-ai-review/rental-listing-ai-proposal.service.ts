import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { HasuraUserService } from '../hasura/hasura-user.service';
import { MerchantLifecycleService } from '../merchant-lifecycle/merchant-lifecycle.service';
import { isActivePersona } from '../users/persona.util';
import { RentalListingAiReviewService } from './rental-listing-ai-review.service';
import * as Q from './rental-listing-ai-review.queries';
import { AcceptAiProposalDto } from './dto/rental-listing-ai-review.dto';

@Injectable()
export class RentalListingAiProposalService {
  constructor(
    private readonly hasuraSystem: HasuraSystemService,
    private readonly hasuraUser: HasuraUserService,
    private readonly reviewService: RentalListingAiReviewService,
    private readonly merchantLifecycleService: MerchantLifecycleService
  ) {}

  async getProposal(listingId: string) {
    await this.assertBusinessOwnsListing(listingId);
    const data = await this.loadProposal(listingId);
    const listing = data.rental_location_listings_by_pk;
    const rawReview = data.rental_listing_ai_reviews?.[0] ?? null;
    const review = this.isPendingProposal(listing, rawReview)
      ? rawReview
      : null;
    return {
      listing,
      proposal: review,
    };
  }

  async acceptProposal(listingId: string, dto: AcceptAiProposalDto) {
    const businessId = await this.requireBusinessId();
    const data = await this.loadProposal(listingId);
    const listing = data.rental_location_listings_by_pk;
    const review = data.rental_listing_ai_reviews?.[0] ?? null;
    this.assertProposalActionable(listing, review);
    this.assertOwned(listing, businessId);
    const appliedAny = await this.applyAcceptedCopy(
      listing.rental_item.id,
      review,
      dto
    );
    const resolution: 'accepted' | 'dismissed' = appliedAny
      ? 'accepted'
      : 'dismissed';
    if (listing.moderation_status === 'proposal_pending') {
      await this.markApproved(listingId);
      await this.resolveSuggestions(review.id, resolution);
      await this.merchantLifecycleService.recompute(
        businessId,
        'rental_listing_approved'
      );
    } else {
      await this.resolveSuggestions(review.id, resolution);
    }
    return { success: true };
  }

  async declineProposal(listingId: string) {
    const businessId = await this.requireBusinessId();
    const data = await this.loadProposal(listingId);
    const listing = data.rental_location_listings_by_pk;
    const review = data.rental_listing_ai_reviews?.[0] ?? null;
    this.assertProposalActionable(listing, review);
    this.assertOwned(listing, businessId);
    await this.resolveSuggestions(review.id, 'dismissed');
    if (listing.moderation_status === 'proposal_pending') {
      await this.hasuraSystem.executeMutation(Q.RESET_LISTING_PENDING, {
        id: listingId,
      });
      await this.reviewService.requestReview(listingId);
    }
    return { success: true };
  }

  private async loadProposal(listingId: string) {
    return this.hasuraSystem.executeQuery<{
      rental_location_listings_by_pk: any | null;
      rental_listing_ai_reviews: any[];
    }>(Q.GET_AI_PROPOSAL_FOR_LISTING, { listingId });
  }

  private isPendingProposal(listing: any, review: any): boolean {
    if (!listing || !review) return false;
    if (review.suggestion_resolution === 'pending') {
      return (
        listing.moderation_status === 'approved' ||
        listing.moderation_status === 'proposal_pending'
      );
    }
    return (
      listing.moderation_status === 'proposal_pending' &&
      review.suggestion_resolution == null
    );
  }

  private assertProposalActionable(listing: any, review: any): void {
    if (!listing) {
      throw new HttpException('Listing not found', HttpStatus.NOT_FOUND);
    }
    if (listing.moderation_status === 'proposal_pending' && !review) {
      throw new HttpException('No AI proposal found', HttpStatus.NOT_FOUND);
    }
    if (!this.isPendingProposal(listing, review)) {
      throw new HttpException(
        'Listing does not have a pending AI proposal',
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

  private assertOwned(listing: any, businessId: string): void {
    if (listing.rental_item?.business_id !== businessId) {
      throw new HttpException('Forbidden', HttpStatus.FORBIDDEN);
    }
  }

  private async assertBusinessOwnsListing(listingId: string): Promise<void> {
    const businessId = await this.requireBusinessId();
    const data = await this.loadProposal(listingId);
    if (!data.rental_location_listings_by_pk) {
      throw new HttpException('Listing not found', HttpStatus.NOT_FOUND);
    }
    this.assertOwned(data.rental_location_listings_by_pk, businessId);
  }

  private async requireBusinessId(): Promise<string> {
    const user = await this.hasuraUser.getUser();
    if (!isActivePersona(user, 'business') || !user.business?.id) {
      throw new HttpException('Business profile required', HttpStatus.FORBIDDEN);
    }
    return user.business.id;
  }

  private async applyAcceptedCopy(
    itemId: string,
    review: any,
    dto: AcceptAiProposalDto
  ): Promise<boolean> {
    const _set: Record<string, string> = {};
    if (dto.applyTitle !== false) {
      const name = (dto.title ?? review.proposed_title)?.trim();
      if (name) _set.name = name;
    }
    if (dto.applyDescription !== false) {
      const description = (
        dto.description ?? review.proposed_description
      )?.trim();
      if (description) _set.description = description;
    }
    if (!Object.keys(_set).length) return false;
    await this.hasuraSystem.executeMutation(Q.UPDATE_RENTAL_ITEM_COPY, {
      id: itemId,
      _set,
    });
    return true;
  }

  private async markApproved(listingId: string): Promise<void> {
    const now = new Date().toISOString();
    await this.hasuraSystem.executeMutation(Q.APPLY_LISTING_MODERATION, {
      id: listingId,
      status: 'approved',
      moderatedAt: now,
      moderatorId: null,
      source: 'business_accept',
      aiReviewedAt: now,
    });
  }
}
