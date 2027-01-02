import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { buildNetPricing } from '../order-pricing/order-pricing.util';
import {
  MAX_NEGOTIATION_COUNTERS,
  assertValidOfferTransition,
  computeBuyerPriceFromMerchantOffer,
  computeMerchantBasisForBuyerOffer,
  computeMerchantNetForOffer,
  isOfferBelowMinimum,
  resolveApplicableNegotiatedPrice,
  resolveNegotiationEligibility,
  validateOfferAmount,
} from './price-negotiation.util';

describe('price-negotiation.util', () => {
  describe('resolveNegotiationEligibility (strict precedence)', () => {
    it('market OFF beats everything (location ON, item ON)', () => {
      expect(
        resolveNegotiationEligibility({
          isRestaurant: false,
          marketEnabled: false,
          locationNegotiationEnabled: true,
          itemNegotiationEnabled: true,
        })
      ).toEqual({ eligible: false, reason: 'market_disabled' });
    });

    it('restaurant items are ALWAYS excluded even when market, location, and item are ON', () => {
      expect(
        resolveNegotiationEligibility({
          isRestaurant: true,
          marketEnabled: true,
          locationNegotiationEnabled: true,
          itemNegotiationEnabled: true,
        })
      ).toEqual({ eligible: false, reason: 'restaurant_excluded' });
    });

    it('inherits location default (ON) when item setting is null', () => {
      expect(
        resolveNegotiationEligibility({
          isRestaurant: false,
          marketEnabled: true,
          locationNegotiationEnabled: true,
          itemNegotiationEnabled: null,
        })
      ).toEqual({ eligible: true, reason: 'location_default' });
    });

    it('item explicit FALSE overrides location ON', () => {
      expect(
        resolveNegotiationEligibility({
          isRestaurant: false,
          marketEnabled: true,
          locationNegotiationEnabled: true,
          itemNegotiationEnabled: false,
        })
      ).toEqual({ eligible: false, reason: 'item_disabled' });
    });

    it('item explicit TRUE overrides location OFF when market is ON', () => {
      expect(
        resolveNegotiationEligibility({
          isRestaurant: false,
          marketEnabled: true,
          locationNegotiationEnabled: false,
          itemNegotiationEnabled: true,
        })
      ).toEqual({ eligible: true, reason: 'item_enabled' });
    });

    it('is disabled when market ON, location OFF, and item inherits (null)', () => {
      expect(
        resolveNegotiationEligibility({
          isRestaurant: false,
          marketEnabled: true,
          locationNegotiationEnabled: false,
          itemNegotiationEnabled: null,
        })
      ).toEqual({ eligible: false, reason: 'location_disabled' });
    });
  });

  describe('validateOfferAmount', () => {
    it('rejects non-positive and non-finite amounts', () => {
      for (const bad of [0, -100, NaN, Infinity, 'abc']) {
        expect(() =>
          validateOfferAmount({
            amount: bad,
            listedUnitPrice: 10000,
            currency: 'XAF',
          })
        ).toThrow(BadRequestException);
      }
    });

    it('rejects amounts exceeding the listed price', () => {
      expect(() =>
        validateOfferAmount({
          amount: 10001,
          listedUnitPrice: 10000,
          currency: 'XAF',
        })
      ).toThrow(BadRequestException);
    });

    it('accepts valid positive amounts <= listed price and normalizes to currency minor units', () => {
      expect(
        validateOfferAmount({
          amount: 8500.4,
          listedUnitPrice: 10000,
          currency: 'XAF',
        })
      ).toBe(8500);
      expect(
        validateOfferAmount({
          amount: 42.999,
          listedUnitPrice: 50,
          currency: 'CAD',
        })
      ).toBe(43);
    });
  });

  describe('isOfferBelowMinimum', () => {
    it('returns false when no minimum is configured', () => {
      expect(
        isOfferBelowMinimum({
          offeredBuyerPrice: 100,
          minNegotiablePrice: null,
          commissionRateBps: 700,
          currency: 'XAF',
          pricingMode: 'included_in_price',
        })
      ).toBe(false);
    });

    it('compares directly in included_in_price mode', () => {
      expect(
        isOfferBelowMinimum({
          offeredBuyerPrice: 7999,
          minNegotiablePrice: 8000,
          commissionRateBps: 700,
          currency: 'XAF',
          pricingMode: 'included_in_price',
        })
      ).toBe(true);
      expect(
        isOfferBelowMinimum({
          offeredBuyerPrice: 8000,
          minNegotiablePrice: 8000,
          commissionRateBps: 700,
          currency: 'XAF',
          pricingMode: 'included_in_price',
        })
      ).toBe(false);
    });

    it('accounts for buyer commission markup in added_to_price mode', () => {
      // min merchant price 8000 + 7% = 8560 buyer threshold
      expect(
        isOfferBelowMinimum({
          offeredBuyerPrice: 8559,
          minNegotiablePrice: 8000,
          commissionRateBps: 700,
          currency: 'XAF',
          pricingMode: 'added_to_price',
        })
      ).toBe(true);
      expect(
        isOfferBelowMinimum({
          offeredBuyerPrice: 8560,
          minNegotiablePrice: 8000,
          commissionRateBps: 700,
          currency: 'XAF',
          pricingMode: 'added_to_price',
        })
      ).toBe(false);
    });
  });

  describe('assertValidOfferTransition (state machine)', () => {
    const now = new Date('2027-01-02T12:00:00.000Z');
    const future = '2027-01-03T12:00:00.000Z';
    const past = '2027-01-02T11:59:59.000Z';

    it('allows merchant to accept, counter, or decline a pending client offer', () => {
      for (const action of ['accept', 'counter', 'decline'] as const) {
        expect(() =>
          assertValidOfferTransition({
            offer: {
              status: 'pending',
              lastActorRole: 'client',
              counterCount: 0,
              expiresAt: future,
            },
            actorRole: 'merchant',
            action,
            now,
          })
        ).not.toThrow();
      }
    });

    it('prevents actor from accepting or countering their own latest offer', () => {
      expect(() =>
        assertValidOfferTransition({
          offer: {
            status: 'pending',
            lastActorRole: 'client',
            counterCount: 0,
            expiresAt: future,
          },
          actorRole: 'client',
          action: 'accept',
          now,
        })
      ).toThrow(ForbiddenException);

      expect(() =>
        assertValidOfferTransition({
          offer: {
            status: 'countered',
            lastActorRole: 'merchant',
            counterCount: 1,
            expiresAt: future,
          },
          actorRole: 'merchant',
          action: 'counter',
          now,
        })
      ).toThrow(ForbiddenException);
    });

    it('rejects counter once MAX_NEGOTIATION_COUNTERS (3) is reached, while still allowing accept/decline', () => {
      expect(() =>
        assertValidOfferTransition({
          offer: {
            status: 'countered',
            lastActorRole: 'merchant',
            counterCount: MAX_NEGOTIATION_COUNTERS,
            expiresAt: future,
          },
          actorRole: 'client',
          action: 'counter',
          now,
        })
      ).toThrow(BadRequestException);

      expect(() =>
        assertValidOfferTransition({
          offer: {
            status: 'countered',
            lastActorRole: 'merchant',
            counterCount: MAX_NEGOTIATION_COUNTERS,
            expiresAt: future,
          },
          actorRole: 'client',
          action: 'accept',
          now,
        })
      ).not.toThrow();
    });

    it('rejects transitions on expired or already-terminal offers', () => {
      expect(() =>
        assertValidOfferTransition({
          offer: {
            status: 'pending',
            lastActorRole: 'client',
            counterCount: 0,
            expiresAt: past,
          },
          actorRole: 'merchant',
          action: 'accept',
          now,
        })
      ).toThrow(ConflictException);

      expect(() =>
        assertValidOfferTransition({
          offer: {
            status: 'accepted',
            lastActorRole: 'client',
            counterCount: 0,
            expiresAt: future,
          },
          actorRole: 'merchant',
          action: 'accept',
          now,
        })
      ).toThrow(ConflictException);
    });
  });

  describe('resolveApplicableNegotiatedPrice & pricing pipeline parity', () => {
    const now = new Date('2027-01-02T12:00:00.000Z');
    const validHold = {
      status: 'active',
      agreedUnitPrice: 8500,
      currency: 'XAF',
      quantity: 1,
      expiresAt: '2027-01-03T12:00:00.000Z',
    };

    const listing = {
      line: { businessInventoryId: 'inv-1', itemVariantId: null as string | null },
    };
    const boundHold = {
      ...validHold,
      negotiatedInventoryId: 'inv-1' as string | null,
      itemVariantId: null as string | null,
    };

    it('applies agreed price when active, unexpired, matching currency, within qty, and <= listed', () => {
      expect(
        resolveApplicableNegotiatedPrice({
          hold: boundHold,
          requestedQuantity: 1,
          currency: 'XAF',
          listedBuyerPrice: 10000,
          now,
          ...listing,
        })
      ).toBe(8500);
    });

    it('rejects expired, consumed, currency-mismatched, over-quantity, or above-listed holds', () => {
      expect(
        resolveApplicableNegotiatedPrice({
          hold: { ...boundHold, expiresAt: '2027-01-02T11:00:00.000Z' },
          requestedQuantity: 1,
          currency: 'XAF',
          listedBuyerPrice: 10000,
          now,
          ...listing,
        })
      ).toBeNull();

      expect(
        resolveApplicableNegotiatedPrice({
          hold: { ...boundHold, status: 'consumed' },
          requestedQuantity: 1,
          currency: 'XAF',
          listedBuyerPrice: 10000,
          now,
          ...listing,
        })
      ).toBeNull();

      expect(
        resolveApplicableNegotiatedPrice({
          hold: boundHold,
          requestedQuantity: 2,
          currency: 'XAF',
          listedBuyerPrice: 10000,
          now,
          ...listing,
        })
      ).toBeNull();

      expect(
        resolveApplicableNegotiatedPrice({
          hold: boundHold,
          requestedQuantity: 1,
          currency: 'CAD',
          listedBuyerPrice: 10000,
          now,
          ...listing,
        })
      ).toBeNull();

      expect(
        resolveApplicableNegotiatedPrice({
          hold: boundHold,
          requestedQuantity: 1,
          currency: 'XAF',
          listedBuyerPrice: 8000,
          now,
          ...listing,
        })
      ).toBeNull();
    });

    it.each([
      ['differently priced variant', 25000],
      ['same-priced variant', 10000],
    ])('does not apply a base-listing hold to a %s', (_name, price) => {
      expect(
        resolveApplicableNegotiatedPrice({
          hold: boundHold,
          requestedQuantity: 1,
          currency: 'XAF',
          listedBuyerPrice: price,
          now,
          line: { businessInventoryId: 'inv-1', itemVariantId: 'variant-a' },
        })
      ).toBeNull();
    });

    describe('two variants at the same price', () => {
      const variantHold = { ...boundHold, itemVariantId: 'variant-a' };
      const resolve = (
        hold: typeof variantHold,
        businessInventoryId: string,
        itemVariantId: string | null
      ) =>
        resolveApplicableNegotiatedPrice({
          hold,
          requestedQuantity: 1,
          currency: 'XAF',
          listedBuyerPrice: 10000,
          now,
          line: { businessInventoryId, itemVariantId },
        });

      it('applies only to the variant that was negotiated', () => {
        expect(resolve(variantHold, 'inv-1', 'variant-a')).toBe(8500);
        expect(resolve(variantHold, 'inv-1', 'variant-b')).toBeNull();
        expect(resolve(variantHold, 'inv-1', null)).toBeNull();
        expect(resolve(variantHold, 'inv-2', 'variant-a')).toBeNull();
      });

      it('rejects a reserved price with no recorded inventory', () => {
        expect(
          resolve(
            { ...variantHold, negotiatedInventoryId: null },
            'inv-1',
            'variant-a'
          )
        ).toBeNull();
        expect(
          resolveApplicableNegotiatedPrice({
            hold: validHold,
            requestedQuantity: 1,
            currency: 'XAF',
            listedBuyerPrice: 10000,
            now,
            ...listing,
          })
        ).toBeNull();
      });
    });

    it('computes merchant net identically to buildNetPricing across pricing modes', () => {
      for (const mode of ['included_in_price', 'added_to_price'] as const) {
        const net = buildNetPricing({
          lines: [{ merchantUnitPrice: 8500, quantity: 1, buyerUnitPrice: 8500 }],
          commissionRateBps: 700,
          promoApplied: false,
          currency: 'XAF',
          pricingMode: mode,
        });
        expect(
          computeMerchantNetForOffer({
            offeredBuyerPrice: 8500,
            commissionRateBps: 700,
            currency: 'XAF',
            pricingMode: mode,
          })
        ).toBe(net.lines[0].merchantUnitPrice);
      }
    });
  });

  describe('dual-basis conversion (computeMerchantBasisForBuyerOffer & computeBuyerPriceFromMerchantOffer)', () => {
    it('converts buyer offer to merchant listed-price basis in added_to_price mode and back', () => {
      // Merchant listed 30,000 XAF; 7% gross-up -> buyer listed ~32,258 XAF
      const buyerListed = computeBuyerPriceFromMerchantOffer({
        merchantAmount: 30000,
        commissionRateBps: 700,
        currency: 'XAF',
        pricingMode: 'added_to_price',
        listedBuyerPrice: 35000,
      });
      expect(buyerListed).toBeGreaterThan(30000);

      // Client offers buyerListed -> merchant basis round-trips back to ~30,000 XAF
      const merchantBasis = computeMerchantBasisForBuyerOffer({
        offeredBuyerPrice: buyerListed,
        commissionRateBps: 700,
        currency: 'XAF',
        pricingMode: 'added_to_price',
      });
      expect(Math.abs(merchantBasis - 30000)).toBeLessThanOrEqual(2);

      // Merchant counters with 26,000 XAF (merchant terms) -> client sees > 26,000 XAF (buyer terms), <= buyerListed
      const counterBuyer = computeBuyerPriceFromMerchantOffer({
        merchantAmount: 26000,
        commissionRateBps: 700,
        currency: 'XAF',
        pricingMode: 'added_to_price',
        listedBuyerPrice: buyerListed,
      });
      expect(counterBuyer).toBeGreaterThan(26000);
      expect(counterBuyer).toBeLessThanOrEqual(buyerListed);
    });

    it('keeps buyer and merchant listed-price basis equal in included_in_price mode (before commission)', () => {
      const merchantBasis = computeMerchantBasisForBuyerOffer({
        offeredBuyerPrice: 24000,
        commissionRateBps: 700,
        currency: 'XAF',
        pricingMode: 'included_in_price',
      });
      expect(merchantBasis).toBe(24000);

      const buyerCounter = computeBuyerPriceFromMerchantOffer({
        merchantAmount: 26000,
        commissionRateBps: 700,
        currency: 'XAF',
        pricingMode: 'included_in_price',
        listedBuyerPrice: 30000,
      });
      expect(buyerCounter).toBe(26000);
    });

    it('caps converted merchant counter-offer at listedBuyerPrice on rounding edge cases', () => {
      const capped = computeBuyerPriceFromMerchantOffer({
        merchantAmount: 30000,
        commissionRateBps: 700,
        currency: 'XAF',
        pricingMode: 'added_to_price',
        listedBuyerPrice: 32000,
      });
      expect(capped).toBe(32000);
    });
  });
});
