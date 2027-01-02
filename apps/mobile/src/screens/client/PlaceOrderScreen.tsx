import { preflightBlockerText, translateCheckoutBlocker } from '../../utils/checkoutBlockerText';
import { CheckoutDelayNotes } from '../../components/store/MerchantPresenceLine';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { payAfterCopyVariantForPreflight, resolveCreatedPayAfter } from '../../utils/payAfterConfirm';
import { resolveDeliveryCoverage } from '../../utils/checkoutPresentation';
import {
  deliveryAddressCheckBlocks,
  deliveryAddressCheckStatus,
} from '../../utils/deliveryAddressCheck';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { DeliveryAddressCheckNotice } from '../../components/place-order/DeliveryAddressCheckNotice';
import type { CountryCode } from 'libphonenumber-js';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { AppModal } from '../../components/common/AppModal';
import { CheckoutStickyActionBar } from '../../components/common/CheckoutStickyActionBar';
import type { CheckoutStickyBreakdownLine } from '../../components/common/CheckoutStickyActionBar';
import { KitchenClosedStickyPanel } from '../../components/checkout/KitchenClosedStickyPanel';
import {
  keyboardAwareScrollProps,
  useKeyboardVerticalOffset,
} from '../../hooks/useKeyboardVerticalOffset';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  ActivityIndicator,
  Button,
  IconButton,
  Snackbar,
  Text,
  TextInput,
} from 'react-native-paper';
import { agentApi } from '../../services/agentApi';
import { checkoutAnalytics } from '../../services/checkoutAnalytics';
import { useTheme } from '../../contexts/ThemeContext';
import { isAfricanMarketCountry } from '../../constants/marketCountries';
import { PlaceOrderDeliveryWindowBlock } from '../../components/browse/PlaceOrderDeliveryWindowBlock';
import { PlaceOrderPaymentBlock } from '../../components/browse/PlaceOrderPaymentBlock';
import {
  MobileCheckoutInlinePhone,
  useContinueAfterPhoneSave,
  useMobileInlineCheckoutPhone,
} from '../../components/browse/MobileCheckoutInlinePhone';
import { VariantOptionPicker } from '../../components/browse/VariantOptionPicker';
import { MobilePaymentPhoneChooserSheet } from '../../components/dialogs/MobilePaymentPhoneChooserSheet';
import { MobilePaymentPhoneVerifyModal } from '../../components/dialogs/MobilePaymentPhoneVerifyModal';
import { ActionLoadingDialog } from '../../components/feedback/ActionLoadingDialog';
import { PlaceOrderSummaryCard } from '../../components/browse/PlaceOrderSummaryCard';
import { afterTaxParts, findTaxPreviewLine } from '../../utils/checkoutTaxPreview';
import { singleCheckoutLineSubtotal, unitPriceFromLineSubtotal } from '../../utils/pickupPrices';
import { appliedPurchaseCredit } from '../../utils/purchaseCredits';
import { PlaceOrderAddressStep } from '../../components/place-order/PlaceOrderAddressStep';
import { PlaceOrderDeliveryAddressBlock } from '../../components/place-order/PlaceOrderDeliveryAddressBlock';
import { useCurrentLocationDeliveryAddress } from '../../hooks/useCurrentLocationDeliveryAddress';
import {
  offeredFulfillmentCount,
  PlaceOrderFulfillmentChoice,
  type OrderFulfillment,
} from '../../components/place-order/PlaceOrderFulfillmentChoice';
import { GuidedCheckoutCard } from '../../components/checkout/GuidedCheckoutCard';
import {
  PlaceOrderFulfillmentCards,
  type FulfillmentCard,
  type FulfillmentCardLine,
} from '../../components/place-order/PlaceOrderFulfillmentCards';
import {
  FULFILLMENT_CARDS_KEY,
  fulfillmentCardPayments,
  fulfillmentCardTiming,
  fulfillmentDeliveryFee,
} from '../../utils/fulfillmentCards';
import { PlaceOrderSpecialInstructions } from '../../components/place-order/PlaceOrderSpecialInstructions';
import { AlcoholAgeConfirmRow } from '../../components/checkout/AlcoholAgeConfirmRow';
import { AddressCapture } from '../../components/forms/AddressCapture';
import type { DeliveryAddressFormValue } from '../../components/forms/DeliveryAddressForm';
import { NoticeBanner } from '../../components/common/NoticeBanner';
import { DiasporaCheckoutBanner } from '../../components/checkout/DiasporaCheckoutBanner';
import { RecipientPicker } from '../../components/checkout/RecipientPicker';
import { PayerChargeSummary } from '../../components/checkout/PayerChargeSummary';
import { CheckoutChoiceSummary } from '../../components/checkout/CheckoutChoiceSummary';
import { CashAtPickupSelectorCard } from '../../components/checkout/CashAtPickupSelectorCard';
import { CashAtDeliveryOptionCard } from '../../components/checkout/CashAtDeliveryOptionCard';
import {
  checkoutSubmitLabel,
  resolveMobileMoneyDeliveryChoice,
} from '../../utils/checkoutPaymentChoices';
import type { CheckoutPaymentMethod } from '../../types/checkout';
import {
  getCashAtPickupBlockerCopy,
  isCashAtPickupBlockerCode,
} from '../../utils/cashAtPickup';
import { CheckoutProgressStepper } from '../../components/checkout/CheckoutProgressStepper';
import { PaymentMethodLockedRow } from '../../components/checkout/PaymentMethodLockedRow';
import { ReservationDepositExplainer } from '../../components/checkout/ReservationDepositExplainer';
import {
  checkoutReceiveDisabledReason,
  checkoutReviewDisabledReason,
  isCheckoutBackNavigation,
  type CheckoutFlowStep,
} from '../../utils/checkoutReceiveStep';
import { useClientAddresses } from '../../hooks/useClientAddresses';
import { resolveDepositAmount, isMoMoDepositCheckoutPath, preflightDepositCopy } from '../../types/deposit';
import { useClientProfileForPlaceOrder } from '../../hooks/useClientProfileForPlaceOrder';
import { useCheckoutOrchestrator } from '../../hooks/useCheckoutOrchestrator';
import { useCompleteAddressPrompt } from '../../hooks/useCompleteAddressPrompt';
import { useInventoryItemDetail } from '../../hooks/useInventoryItemDetail';
import { useIsStripeRail } from '../../hooks/useIsStripeRail';
import { usePlaceOrderDeliveryFee } from '../../hooks/usePlaceOrderDeliveryFee';
import { useResolvedCheckout } from '../../hooks/useResolvedCheckout';
import { usePlaceOrderDiscountCode } from '../../hooks/usePlaceOrderDiscountCode';
import { useCheckoutLinkedMoMoPhone } from '../../hooks/useCheckoutLinkedMoMoPhone';
import { useAutoLinkProfileMoMoPhone } from '../../hooks/useAutoLinkProfileMoMoPhone';
import type { ClientRootStackParamList, PlaceOrderParams } from '../../navigation/types';
import type { CatalogInventoryItem } from '../../types/inventoryCatalog';
import type { ClientDeliveryWindowPayload } from '../../types/deliveryWindow';
import type { CreateOrderPayload, RecipientContact } from '../../types/clientOrder';
import type { SavedRecipient } from '../../types/recipient';
import {
  catalogOrderedImages,
  formatCatalogMoney,
} from '../../utils/catalogInventoryDisplay';
import { alignCatalogAddressToCscFields } from '../../utils/addressRegionMatch';
import { checkoutPreflightBlocker } from '../../utils/checkoutPreflightBlocker';
import {
  checkoutEtaLine,
  checkoutWindowSectionVisible,
  checkoutWindowStickyText,
} from '../../utils/checkoutWindowSummary';
import { isAddressComplete } from '../../utils/addressCompleteness';
import {
  cartShippingAvailability,
  fulfillmentNeedsAddress,
  fulfillmentNeedsWindow,
} from '../../utils/fulfillmentMethod';
import { isFoodCatalogItem } from '../../utils/foodAvailability';
import {
  availableBaseUnitsForSelection,
  effectiveVariantUnitPrice,
  orderLineBounds,
  orderedVariantImages,
  packQuantityOf,
  unitPriceWithListingDeal,
} from '../../types/business/itemVariant';
import { shouldShowDeliveryFeeRow } from '../../utils/deliveryFeeRow';
import {
  SHOPPER_BASE_VARIANT_ID,
  isShopperBaseVariantId,
  shopperVariantOptions,
  toOrderItemVariantId,
} from '../../utils/shopperVariantSelection';
import {
  addressesInCountry,
  buildRecipientPayload,
  dropOffAddressesForFulfillment,
  isRecipientDraftIncomplete,
  needsRecipientDeliveryAddress,
  normalizeCountryIso,
  requiresStripePayNow,
  usableDeliveryAddressId,
} from '../../utils/diasporaCheckout';
import { formatMoney } from '../../utils/money';

const BLANK_ADDRESS_FORM: DeliveryAddressFormValue = {
  address_line_1: '',
  address_line_2: '',
  city: '',
  state: '',
  postal_code: '',
  country: '',
};

type Fulfillment = OrderFulfillment;
type PayTiming = 'pay_now' | 'pay_at_delivery' | 'pay_at_pickup';

function unitPrice(item: CatalogInventoryItem, variantId: string | null): number {
  const dbVariantId =
    variantId && !isShopperBaseVariantId(variantId) ? variantId : null;
  const variant = item.item.item_variants?.find((candidate) => candidate.id === dbVariantId);
  const override = item.variant_price_overrides?.find(
    (candidate) => candidate.item_variant_id === dbVariantId
  );
  const base = effectiveVariantUnitPrice(variant, item.selling_price, override);
  return unitPriceWithListingDeal(
    base,
    item.selling_price,
    item.hasActiveDeal,
    item.original_price,
    item.discounted_price
  ).unit;
}

export default function PlaceOrderScreen() {
  const { t, i18n } = useTranslation();
  const { colors, typography, borderRadius, spacing } = useTheme();
  const keyboardVerticalOffset = useKeyboardVerticalOffset();
  const navigation = useNavigation<NativeStackNavigationProp<ClientRootStackParamList>>();
  const route = useRoute<RouteProp<{ PlaceOrder: PlaceOrderParams }, 'PlaceOrder'>>();
  const { inventoryItemId, variantId: initialVariantId, quantity: routeQuantity } = route.params;

  const { item, loading: itemLoading, error: itemError } = useInventoryItemDetail(inventoryItemId, {
    withAuth: true,
  });
  const { addresses, loading: addrLoading, error: addrError, refetch: refetchAddresses } = useClientAddresses();
  const { user: meUser, loading: profileLoading } = useClientProfileForPlaceOrder();
  const { isStripeRail, loading: stripeRailLoading } = useIsStripeRail();
  const { placeSingleOrder, submitting } = useCheckoutOrchestrator();
  const { openPrompt, Prompt: CompleteAddressPromptEl } = useCompleteAddressPrompt();

  const sellerCountry = item?.business_location?.address?.country?.trim().toUpperCase();
  const pickupEnabled = Boolean(item?.item.pay_at_pickup_enabled);
  const shippingEnabled = Boolean(item?.item.shipping_enabled);

  const [quantity, setQuantity] = useState(() => Math.max(1, Math.floor(routeQuantity ?? 1)));
  const [addressId, setAddressId] = useState('');
  const [variantId, setVariantId] = useState<string | null>(null);
  const [fulfillment, setFulfillment] = useState<Fulfillment>('pickup');
  const [eatIn, setEatIn] = useState(false);
  // Pickup is the default when available; confirmed immediately.
  const [hasChosenFulfillment, setHasChosenFulfillment] = useState(true);
  // Online checkout pays now; pay on delivery is selected as its own payment method.
  const [payTiming, setPayTiming] = useState<PayTiming>('pay_now');
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<CheckoutPaymentMethod>('online');
  const [instructions, setInstructions] = useState('');
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [snack, setSnack] = useState<string | null>(null);
  const [checkoutStep, setCheckoutStep] = useState<CheckoutFlowStep>('receive');
  const [couponExpanded, setCouponExpanded] = useState(false);
  const [deliveryScheduleOk, setDeliveryScheduleOk] = useState(true);
  const [deliveryWindow, setDeliveryWindow] = useState<ClientDeliveryWindowPayload | null>(null);
  const [deliveryWindowLabel, setDeliveryWindowLabel] = useState<string | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  const deliveryAddressBlockY = useRef(0);
  const scrollToDeliveryAddress = useCallback(() => {
    scrollRef.current?.scrollTo({
      y: Math.max(0, deliveryAddressBlockY.current - 16),
      animated: true,
    });
  }, []);
  const [addAddressModalVisible, setAddAddressModalVisible] = useState(false);
  const [addAddressForm, setAddAddressForm] = useState<DeliveryAddressFormValue>(BLANK_ADDRESS_FORM);
  const [addAddressSaving, setAddAddressSaving] = useState(false);
  
  // Diaspora: recipient is always required once preflight confirms diaspora.
  const [recipient, setRecipient] = useState<Partial<RecipientContact>>({
    name: '',
    phone: '',
    notify_whatsapp: true,
  });
  const [savedRecipientId, setSavedRecipientId] = useState<string | null>(null);
  /** When true, do not auto-pick a delivery address (recipient just changed). */
  const [suppressAddressAutoSelect, setSuppressAddressAutoSelect] = useState(false);
  
  const fulfillmentConfirmed =
    !(pickupEnabled || shippingEnabled) || hasChosenFulfillment;

  const fulfillmentCountryIso = (sellerCountry ?? '').trim().toUpperCase();
  const payerCountryIso = normalizeCountryIso(
    addresses.find((a) => a.is_primary)?.country ?? addresses[0]?.country
  );
  const sendingOrderHome = Boolean(
    fulfillmentCountryIso && payerCountryIso && payerCountryIso !== fulfillmentCountryIso
  );
  const addressesForDelivery = useMemo(
    () =>
      dropOffAddressesForFulfillment(
        addresses,
        fulfillmentCountryIso,
        fulfillmentNeedsAddress(fulfillment)
      ),
    [addresses, fulfillment, fulfillmentCountryIso]
  );
  const deliveryAddressId = usableDeliveryAddressId(addressId, addressesForDelivery);
  // Debounce address switches so tapping through addresses sends one preflight.
  const preflightAddressId = useDebouncedValue(deliveryAddressId, 300);
  const addressCheckPending = preflightAddressId !== deliveryAddressId;

  const basePreflightRequest = useMemo(() => {
    if (!item) return null;
    const orderVariantId = toOrderItemVariantId(variantId);
    const line = {
      business_inventory_id: item.id,
      quantity,
      ...(orderVariantId ? { item_variant_id: orderVariantId } : {}),
    };
    const address =
      preflightAddressId && fulfillmentNeedsAddress(fulfillment)
        ? { delivery_address_id: preflightAddressId }
        : {};
    if (preflightAddressId && fulfillmentNeedsAddress(fulfillment)) {
      return {
        items: [line],
        fulfillment_method: fulfillment,
        ...address,
      };
    }
    if (fulfillment === 'pickup' || sellerCountry) {
      return {
        items: [line],
        fulfillment_method: fulfillment,
        ...(sellerCountry ? { provisional_country: sellerCountry } : {}),
        ...address,
      };
    }
    return null;
  }, [
    preflightAddressId,
    fulfillment,
    item,
    quantity,
    sellerCountry,
    variantId,
  ]);

  const preflightRequest = useMemo(() => {
    if (!basePreflightRequest) return null;
    return {
      ...basePreflightRequest,
      payment_timing: payTiming,
      ...(fulfillment === 'pickup' ? { payment_method: selectedPaymentMethod } : {}),
    };
  }, [basePreflightRequest, fulfillment, payTiming, selectedPaymentMethod]);

  const {
    config: preflightConfig,
    loading: preflightLoading,
    refetch: refetchPreflight,
    resolvedKey: preflightResolvedKey,
  } = useResolvedCheckout({
    request: preflightRequest,
    enabled: Boolean(item),
  });

  const checkoutBlocker = useMemo(
    () => checkoutPreflightBlocker(preflightConfig, preflightLoading),
    [preflightConfig, preflightLoading]
  );

  const shippingEligible = useMemo(
    () => cartShippingAvailability(preflightConfig?.groups ?? []).eligible,
    [preflightConfig]
  );

  // When a resolved config is available, prefer its checkout_method over the
  // buyer-rail useIsStripeRail hook. Falls back to legacy hook while preflight loads.
  const resolvedIsStripeRail = preflightConfig
    ? preflightConfig.checkout_method === 'STRIPE'
    : isStripeRail;

  const isDiasporaEarly = requiresStripePayNow(preflightConfig?.diaspora);
  const cashOnlyMarket = preflightConfig?.cash_only_market === true;
  const cashAtPickupEligible = preflightConfig?.cash_at_pickup_eligible === true;
  const hasActiveOnlineRail = preflightConfig?.has_active_online_rail !== false;
  const cashAtPickupActive =
    fulfillment === 'pickup' &&
    !isDiasporaEarly &&
    (preflightConfig?.cash_at_pickup_active === true ||
      cashOnlyMarket ||
      (cashAtPickupEligible && selectedPaymentMethod === 'cash_at_pickup'));
  const cashAtDeliveryEligible = preflightConfig?.cash_at_delivery_eligible === true;
  const cashAtDeliveryMaxExceeded = preflightConfig?.cash_at_delivery_max_exceeded === true;
  const payOnDeliveryOnly =
    preflightConfig?.checkout_method === 'MOBILE_MONEY' &&
    preflightConfig?.momo_pay_now_delivery_enabled !== true &&
    preflightConfig?.pay_after_merchant_confirm_eligible !== true;
  const cashAtDeliveryActive =
    fulfillment === 'delivery' &&
    !isDiasporaEarly &&
    !resolvedIsStripeRail &&
    cashAtDeliveryEligible &&
    (selectedPaymentMethod === 'cash_at_delivery' || payOnDeliveryOnly);
  useEffect(() => {
    if (cashOnlyMarket && fulfillment === 'pickup' && selectedPaymentMethod !== 'cash_at_pickup') {
      setSelectedPaymentMethod('cash_at_pickup');
    }
  }, [cashOnlyMarket, fulfillment, selectedPaymentMethod]);
  const needsLinkedMoMoPhone =
    fulfillmentConfirmed && !isDiasporaEarly && !resolvedIsStripeRail && !cashAtPickupActive && !cashAtDeliveryActive;
  const linkedMoMo = useCheckoutLinkedMoMoPhone(needsLinkedMoMoPhone);

  // Delivery is offered only after the shared check returns available.
  // #594 (flag on only): ASAP out but a dedicated agent covers some slots, so
  // delivery is offered scheduled-only for those slots (cart-level list).
  const deliveryCoverage = useMemo(
    () => resolveDeliveryCoverage(preflightConfig?.delivery_availability),
    [preflightConfig?.delivery_availability]
  );
  // Delivery stays offered whatever the default address or agent availability:
  // the shopper picks delivery, then an address, and only then is delivery
  // checked for that address (see deliveryCheckStatus below).
  const deliveryOffered = true;
  const deliveryCheckStatus = deliveryAddressCheckStatus({
    isDelivery: fulfillment === 'delivery',
    addressId: deliveryAddressId,
    loading: preflightLoading || addressCheckPending,
    availability: preflightConfig?.delivery_availability,
    coverage: deliveryCoverage,
    preflightLoaded: Boolean(preflightConfig),
  });
  const deliveryKnownUnavailable = deliveryCheckStatus === 'unavailable';

  // Funnel analytics: track the first time the unavailable notice is shown.
  const unavailableTrackedRef = useRef(false);
  useEffect(() => {
    if (deliveryKnownUnavailable && !unavailableTrackedRef.current) {
      unavailableTrackedRef.current = true;
      checkoutAnalytics.deliveryUnavailableShown({ checkout_mode: 'single' });
    }
  }, [deliveryKnownUnavailable]);

  const switchToPickupFromUnavailable = useCallback(() => {
    checkoutAnalytics.switchedToPickup({ checkout_mode: 'single' });
    setFulfillment('pickup');
    setHasChosenFulfillment(true);
  }, []);

  const chooseFulfillment = useCallback(
    (value: Fulfillment) => {
      setFulfillment(value);
      if (value !== 'pickup') setEatIn(false);
      setHasChosenFulfillment(true);
    },
    []
  );

  // If pickup isn't offered, move to shipping or delivery only once delivery is known.
  useEffect(() => {
    if (!item || fulfillment !== 'pickup' || pickupEnabled) return;
    if (shippingEnabled) {
      setFulfillment('shipping');
      return;
    }
    if (deliveryOffered || (!preflightLoading && preflightConfig)) {
      setFulfillment('delivery');
    }
  }, [
    deliveryOffered,
    fulfillment,
    item,
    pickupEnabled,
    preflightConfig,
    preflightLoading,
    shippingEnabled,
  ]);

  const onDwReadyChange = useCallback((ok: boolean) => {
    setDeliveryScheduleOk(ok);
  }, []);

  const onDwCommit = useCallback((w: ClientDeliveryWindowPayload | null) => {
    setDeliveryWindow(w);
  }, []);

  const onWindowLabel = useCallback((label: string | null) => {
    setDeliveryWindowLabel(label);
  }, []);

  // Switching fulfillment mode invalidates any previously selected schedule,
  // since delivery and pickup fetch slots for different locations/hours.
  useEffect(() => {
    setDeliveryScheduleOk(true);
    setDeliveryWindow(null);
    setDeliveryWindowLabel(null);
  }, [fulfillment]);

  const defaultVariantLabel = t('orders.variant.defaultOption', 'Default');

  const dbVariants = useMemo(() => {
    const raw = item?.item.item_variants ?? [];
    return [...raw]
      .filter((v) => v.is_active !== false)
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  }, [item]);

  const parentImageUrl = useMemo(() => {
    if (!item) return null;
    return catalogOrderedImages(item)[0]?.image_url ?? null;
  }, [item]);

  const variants = useMemo(
    () =>
      shopperVariantOptions({
        defaultLabel: defaultVariantLabel,
        variants: dbVariants,
        parentImageUrl,
      }),
    [defaultVariantLabel, dbVariants, parentImageUrl]
  );

  const variantRowKey = useMemo(() => variants.map((v) => v.id).join('|'), [variants]);

  useEffect(() => {
    if (!item) return;
    if (dbVariants.length === 0) {
      setVariantId(null);
      return;
    }
    const preferred = initialVariantId
      ? isShopperBaseVariantId(initialVariantId)
        ? SHOPPER_BASE_VARIANT_ID
        : initialVariantId
      : null;
    if (preferred && variants.some((v) => v.id === preferred)) {
      setVariantId(preferred);
      return;
    }
    setVariantId((prev) =>
      prev && variants.some((v) => v.id === prev) ? prev : null
    );
  }, [item, variantRowKey, variants, dbVariants.length, initialVariantId]);

  const quantityBounds = useMemo(() => {
    if (!item) return { min: 1, max: 1 };
    const isBase = !variantId || isShopperBaseVariantId(variantId);
    const selected = item.item.item_variants?.find((v) => v.id === variantId);
    const pack = isBase ? 1 : packQuantityOf(selected);
    return orderLineBounds({
      available: availableBaseUnitsForSelection(
        item.computed_available_quantity,
        selected,
        isBase
      ),
      maxOrder: item.item.max_order_quantity,
      minOrder: item.item.min_order_quantity,
      packQuantity: pack,
      ignoresStock: isFoodCatalogItem(item),
      foodSoftMax: 99,
    });
  }, [item, variantId]);

  useEffect(() => {
    setQuantity(Math.max(1, Math.floor(routeQuantity ?? 1)));
  }, [inventoryItemId, routeQuantity]);

  useEffect(() => {
    if (!item) return;
    setQuantity((q) => {
      if (quantityBounds.max < 1) return 0;
      return Math.min(Math.max(q, quantityBounds.min), quantityBounds.max);
    });
  }, [item, quantityBounds.max, quantityBounds.min]);

  const minQ = quantityBounds.min || 1;
  const maxQ = quantityBounds.max;

  const wizardPhase = useMemo((): 'loading' | 'address' | 'checkout' => {
    if (itemLoading || !item) return 'loading';
    if (addrLoading || profileLoading || stripeRailLoading) return 'loading';
    if (addresses.length === 0 && !pickupEnabled) return 'address';
    return 'checkout';
  }, [
    itemLoading,
    item,
    addrLoading,
    profileLoading,
    stripeRailLoading,
    addresses.length,
    pickupEnabled,
  ]);

  // Diaspora orders require Stripe pay-now only; someone else always receives.
  const diasporaContext = preflightConfig?.diaspora;
  const isDiaspora = requiresStripePayNow(diasporaContext);
  const someoneElseReceiving = isDiaspora;
  const captureRecipientAddress = needsRecipientDeliveryAddress(
    someoneElseReceiving,
    fulfillmentNeedsAddress(fulfillment)
  );
  const hideShopperAddressBook =
    sendingOrderHome &&
    !someoneElseReceiving &&
    fulfillmentNeedsAddress(fulfillment);

  const onCurrentLocationResolved = useCallback(async (id: string) => {
    await refetchAddresses();
    setSuppressAddressAutoSelect(false);
    setAddressId(id);
  }, [refetchAddresses]);

  const currentLocation = useCurrentLocationDeliveryAddress({
    auto:
      !addrLoading &&
      addressesForDelivery.length === 0 &&
      fulfillmentNeedsAddress(fulfillment) &&
      !captureRecipientAddress,
    onResolved: onCurrentLocationResolved,
  });

  const selectDeliveryAddress = useCallback(
    (id: string) => {
      setSuppressAddressAutoSelect(false);
      setAddressId(id);
      if (!savedRecipientId) return;
      void agentApi.recipients
        .update(savedRecipientId, { address_id: id })
        .catch(() => {
          setSnack(
            t('diaspora.linkAddressFailed', 'Could not save this address for the recipient.')
          );
        });
    },
    [savedRecipientId, t]
  );

  const onSavedRecipientSelection = useCallback(
    (saved: SavedRecipient | null) => {
      setSavedRecipientId(saved?.id ?? null);
      const linkedId = saved?.address_id ?? null;
      if (linkedId && addressesForDelivery.some((a) => a.id === linkedId)) {
        setSuppressAddressAutoSelect(false);
        setAddressId(linkedId);
        return;
      }
      setSuppressAddressAutoSelect(true);
      setAddressId('');
    },
    [addressesForDelivery]
  );

  const recipientAddressTitle = useMemo(() => {
    const name = recipient.name?.trim();
    if (name) {
      return t('diaspora.recipientAddressTitleFor', 'Delivery address for {{name}}', {
        name,
      });
    }
    return t('diaspora.recipientAddressTitle', 'Recipient delivery address');
  }, [recipient.name, t]);

  // Clear recipient when fulfillment country changes (not on initial mount)
  const prevSellerCountryRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (
      someoneElseReceiving &&
      sellerCountry &&
      prevSellerCountryRef.current !== undefined &&
      prevSellerCountryRef.current !== sellerCountry
    ) {
      setRecipient({
        name: '',
        phone: '',
        notify_whatsapp: true,
      });
      setSavedRecipientId(null);
      setSuppressAddressAutoSelect(true);
      setAddressId('');
    }
    prevSellerCountryRef.current = sellerCountry;
  }, [sellerCountry, someoneElseReceiving]);

  useEffect(() => {
    if (hideShopperAddressBook || !addressesForDelivery.length) {
      setAddressId((id) => (id ? '' : id));
      return;
    }
    if (suppressAddressAutoSelect) return;
    setAddressId((id) => {
      if (id && addressesForDelivery.some((a) => a.id === id)) return id;
      return addressesForDelivery.find((a) => a.is_primary)?.id ?? addressesForDelivery[0].id;
    });
  }, [addressesForDelivery, hideShopperAddressBook, suppressAddressAutoSelect]);

  // Same gate as CartCheckout — only when preflight marks pay-after eligible.
  const isCookedFoodMoMoPayAfter =
    preflightConfig?.pay_after_merchant_confirm_eligible === true;

  useEffect(() => {
    // Diaspora orders always use Stripe pay-now
    if (isDiaspora) {
      setPayTiming('pay_now');
      return;
    }

    const momoPayNowEnabled = preflightConfig?.momo_pay_now_delivery_enabled ?? false;

    if (fulfillment === 'pickup') {
      setPayTiming(resolvedIsStripeRail ? 'pay_now' : 'pay_at_pickup');
    } else if (fulfillment === 'shipping') {
      setPayTiming('pay_now');
    } else if (fulfillment === 'delivery') {
      if (resolvedIsStripeRail) {
        setPayTiming('pay_now');
      } else if (isCookedFoodMoMoPayAfter) {
        // Pay after kitchen confirm; store pay_now so agents get Complete+PIN.
        setPayTiming('pay_now');
      } else if (momoPayNowEnabled) {
        if (payTiming !== 'pay_now') {
          setPayTiming('pay_now');
        }
      } else {
        setPayTiming('pay_at_delivery');
      }
    }
  }, [
    fulfillment,
    resolvedIsStripeRail,
    isDiaspora,
    preflightConfig?.momo_pay_now_delivery_enabled,
    payTiming,
    isCookedFoodMoMoPayAfter,
  ]);

  const selectedAddress = useMemo(
    () => addressesForDelivery.find((a) => a.id === deliveryAddressId),
    [addressesForDelivery, deliveryAddressId]
  );

  const stripeDeliveryAddressIncomplete = useMemo(
    () =>
      resolvedIsStripeRail &&
      fulfillmentNeedsAddress(fulfillment) &&
      !!selectedAddress &&
      !isAddressComplete(selectedAddress),
    [fulfillment, resolvedIsStripeRail, selectedAddress]
  );

  const openCompleteSelectedAddress = useCallback(() => {
    if (!selectedAddress) return;
    openPrompt({
      address: selectedAddress,
      reason: 'checkout',
      onSaved: async () => {
        const list = await refetchAddresses();
        if (list?.some((a) => a.id === selectedAddress.id)) {
          setAddressId(selectedAddress.id);
        }
      },
    });
  }, [openPrompt, refetchAddresses, selectedAddress]);

  const profilePhone = meUser?.phone_number;
  const inlinePhone = useMobileInlineCheckoutPhone({
    required:
      needsLinkedMoMoPhone &&
      !(payTiming === 'pay_now' && preflightConfig?.can_pay_with_wallet === true),
    loading: profileLoading || linkedMoMo.phonesLoading,
    profileReady: Boolean(meUser),
    profilePhone,
    selectedPhoneId: linkedMoMo.selectedPhoneId,
  });
  useAutoLinkProfileMoMoPhone(linkedMoMo, {
    enabled: needsLinkedMoMoPhone,
    profileLoading,
    profilePhone,
  });

  const openAddAddressModal = useCallback(() => {
    const lockedCountry =
      fulfillmentNeedsAddress(fulfillment) && fulfillmentCountryIso
        ? fulfillmentCountryIso
        : '';
    if (!item) {
      setAddAddressForm({ ...BLANK_ADDRESS_FORM, country: lockedCountry });
      setAddAddressModalVisible(true);
      return;
    }
    void (async () => {
      try {
        const addr = item.business_location?.address;
        if (!addr) {
          setAddAddressForm({ ...BLANK_ADDRESS_FORM, country: lockedCountry });
          return;
        }
        const aligned = await alignCatalogAddressToCscFields({
          city: addr.city,
          state: addr.state,
          country: addr.country,
          postal_code: addr.postal_code,
        });
        const country = lockedCountry || aligned.country;
        const sameCountry =
          (aligned.country ?? '').trim().toUpperCase() === (country ?? '').trim().toUpperCase();
        const hidePostal = isAfricanMarketCountry(country);
        setAddAddressForm({
          address_line_1: '',
          address_line_2: '',
          city: sameCountry ? aligned.city : '',
          state: sameCountry ? aligned.state : '',
          country,
          postal_code: sameCountry && !hidePostal ? (addr.postal_code?.trim() ?? '') : '',
        });
      } catch {
        setAddAddressForm({ ...BLANK_ADDRESS_FORM, country: lockedCountry });
      } finally {
        setAddAddressModalVisible(true);
      }
    })();
  }, [fulfillment, fulfillmentCountryIso, item]);

  const submitAddAddress = useCallback(async () => {
    if (
      !addAddressForm.address_line_1.trim() ||
      !addAddressForm.city.trim() ||
      !addAddressForm.state.trim() ||
      !addAddressForm.country.trim()
    ) {
      setSnack(t('client.placeOrder.addressRequiredFields', 'Please fill in address, city, state, and country.'));
      return;
    }
    setAddAddressSaving(true);
    try {
      await agentApi.addresses.create({
        address_line_1: addAddressForm.address_line_1.trim(),
        city: addAddressForm.city.trim(),
        state: addAddressForm.state.trim(),
        country: addAddressForm.country.trim(),
        postal_code: addAddressForm.postal_code.trim() || undefined,
        address_line_2: addAddressForm.address_line_2.trim() || undefined,
        address_type: 'home',
        is_primary: addresses.length === 0,
        latitude: addAddressForm.latitude,
        longitude: addAddressForm.longitude,
      });
      const list = await refetchAddresses();
      setAddAddressModalVisible(false);
      const line = addAddressForm.address_line_1.trim();
      const iso = addAddressForm.country.trim().toUpperCase();
      const created = list.find(
        (a) =>
          a.address_line_1.trim() === line && a.country.trim().toUpperCase() === iso
      );
      const inCountry = iso ? addressesInCountry(list, iso) : list;
      const pick = created ?? inCountry.find((a) => a.is_primary) ?? inCountry[0] ?? list[0];
      if (pick?.id) {
        setSuppressAddressAutoSelect(false);
        setAddressId(pick.id);
        if (savedRecipientId) {
          void agentApi.recipients
            .update(savedRecipientId, { address_id: pick.id })
            .catch(() => {
              setSnack(
                t('diaspora.linkAddressFailed', 'Could not save this address for the recipient.')
              );
            });
        }
      }
    } catch (e: unknown) {
      setSnack(e instanceof Error ? e.message : t('client.placeOrder.error', 'Could not place order.'));
    } finally {
      setAddAddressSaving(false);
    }
  }, [addAddressForm, addresses.length, refetchAddresses, savedRecipientId, t]);

  const deliveryFeeState = usePlaceOrderDeliveryFee({
    itemId: item?.id ?? '',
    addressId: deliveryAddressId,
    enabled: Boolean(
      item &&
        fulfillmentConfirmed &&
        fulfillment === 'delivery' &&
        deliveryAddressId &&
        !addrLoading
    ),
    requiresFastDelivery: false,
    subtotal: (item ? unitPrice(item, variantId) : 0) * quantity,
  });

  const discountCode = usePlaceOrderDiscountCode();

  const currency = item?.item.currency ?? 'XAF';
  const deliveryUnit = item ? unitPrice(item, variantId) : 0;
  // Order-type commissions: pickup / eat-in pays a lower commission, so the item is repriced
  // at the pickup price (the preflight group subtotal once loaded, which is what the order
  // will charge), like the cart checkout. Delivery and shipping keep the delivery price.
  const lineSubtotal = item
    ? singleCheckoutLineSubtotal({
        item,
        variantId,
        quantity,
        deliveryUnitPrice: deliveryUnit,
        fulfillment: fulfillment === 'pickup' && pickupEnabled ? 'pickup' : 'delivery',
        preflightGroupSubtotal:
          !preflightLoading && preflightConfig ? preflightConfig.groups?.[0]?.subtotal : null,
      })
    : 0;
  const unit = unitPriceFromLineSubtotal(lineSubtotal, quantity);

  const unitMoney = useMemo(
    () => (item ? formatCatalogMoney(unit, currency) : ''),
    [currency, item, unit]
  );

  // Canada: this item's price after tax, from the same preflight (absent elsewhere).
  const itemAfterTax = useMemo(
    () =>
      item && !preflightLoading
        ? afterTaxParts(
            findTaxPreviewLine(
              preflightConfig?.groups?.[0],
              // A preview priced for another fulfillment (pickup rate) is not this line's price.
              { inventoryItemId: item.id, variantId, quantity, unitPrice: unit },
              0,
              1
            )
          )
        : null,
    [item, preflightConfig?.groups, preflightLoading, quantity, unit, variantId]
  );

  const stickyTotalLabel =
    itemAfterTax != null ? t('checkout.totalBeforeTax', 'Total (before tax)') : undefined;

  const deliveryFullBefore = useMemo(() => {
    const d = deliveryFeeState.data;
    if (!d) return 0;
    return (Number(d.baseDeliveryFeeBeforeDiscount) || 0) + (Number(d.perKmDeliveryFee) || 0);
  }, [deliveryFeeState.data]);

  const deliveryAmount = useMemo(() => {
    if (fulfillment === 'pickup') return 0;
    if (fulfillment === 'shipping') {
      return Number(preflightConfig?.groups?.[0]?.delivery_fee) || 0;
    }
    return deliveryFeeState.data?.deliveryFee ?? 0;
  }, [deliveryFeeState.data, fulfillment, preflightConfig]);

  const pickupLocations = useMemo(() => {
    const loc = item?.business_location;
    if (!loc) return [];
    const addr = loc.address;
    const address = addr
      ? [addr.address_line_1, addr.city, addr.state, addr.country].filter(Boolean).join(', ')
      : undefined;
    return [{ name: loc.name, address }];
  }, [item]);

  const discountAmount = useMemo(() => {
    if (!discountCode.appliedCode || discountCode.percentage <= 0) return 0;
    const base = lineSubtotal + deliveryAmount;
    return Number(((base * discountCode.percentage) / 100).toFixed(2));
  }, [deliveryAmount, discountCode.appliedCode, discountCode.percentage, lineSubtotal]);

  const grandTotal = Math.max(0, lineSubtotal + deliveryAmount - discountAmount);
  const serviceFee = Number(preflightConfig?.groups?.[0]?.service_fee) || 0;

  const momoPayNowDeliveryEnabled = preflightConfig?.momo_pay_now_delivery_enabled ?? false;

  // Deposit UI only when the server quotes a deposit. Cooked-food orders never
  // take a reservation deposit.
  const isCookedFoodOrder = item != null && isFoodCatalogItem(item);
  // Eat in / take out: only restaurant locations (server eat_in_eligible from
  // preflight). Before preflight answers, use the store summary already loaded
  // with the item.
  const preflightEatIn = preflightConfig?.groups?.[0]?.eat_in_eligible;
  const eatInAvailable =
    pickupEnabled &&
    (typeof preflightEatIn === 'boolean'
      ? preflightEatIn
      : item?.store_fulfillment?.eat_in === true);

  const isDepositPath = useMemo(() => {
    return isMoMoDepositCheckoutPath({
      isDiaspora,
      isStripeRail: resolvedIsStripeRail,
      depositAmount: preflightConfig?.deposit_amount,
      depositRequired: preflightConfig?.deposit_required,
      groupDepositAmount: preflightConfig?.groups?.[0]?.deposit_amount,
      groupDepositRequired: preflightConfig?.groups?.[0]?.deposit_required,
      preflightLoaded: preflightConfig != null,
      momoPayNowDeliveryEnabled,
      payTiming,
      cookedFoodOrder: isCookedFoodOrder || isCookedFoodMoMoPayAfter,
    });
  }, [
    isDiaspora,
    resolvedIsStripeRail,
    preflightConfig,
    payTiming,
    momoPayNowDeliveryEnabled,
    isCookedFoodOrder,
    isCookedFoodMoMoPayAfter,
  ]);

  // Deposit calculation: prefer server deposit_amount, fallback to calculation.
  const depositAmount = useMemo(() => {
    if (!isDepositPath) return null;
    const serverDeposit =
      preflightConfig?.deposit_amount ??
      preflightConfig?.groups?.[0]?.deposit_amount;
    return resolveDepositAmount(grandTotal, serverDeposit);
  }, [
    isDepositPath,
    grandTotal,
    preflightConfig?.deposit_amount,
    preflightConfig?.groups,
  ]);

  const amountDueAfterDeposit = useMemo(() => {
    if (depositAmount == null || depositAmount <= 0) return null;
    const serverDue =
      preflightConfig?.amount_due ??
      preflightConfig?.groups?.[0]?.amount_due;
    if (serverDue != null) return Math.max(0, Number(serverDue));
    return Math.max(0, grandTotal + serviceFee - depositAmount);
  }, [
    depositAmount,
    grandTotal,
    preflightConfig?.amount_due,
    preflightConfig?.groups,
    serviceFee,
  ]);

  const depositCopy = useMemo(
    () => preflightDepositCopy(preflightConfig),
    [preflightConfig]
  );

  const showFirstDeliveryDiscount = useMemo(
    () =>
      fulfillmentConfirmed &&
      fulfillment === 'delivery' &&
      !deliveryFeeState.loading &&
      !deliveryFeeState.error &&
      Boolean(deliveryFeeState.data) &&
      (deliveryFeeState.data?.firstOrderBaseDeliveryDiscountAmount ?? 0) > 0,
    [
      deliveryFeeState.data,
      deliveryFeeState.error,
      deliveryFeeState.loading,
      fulfillment,
      fulfillmentConfirmed,
    ]
  );

  const deliveryAddressMissing =
    fulfillmentConfirmed &&
    fulfillmentNeedsAddress(fulfillment) &&
    !deliveryAddressId &&
    !hideShopperAddressBook;

  const firstDeliveryDiscountAmount = deliveryFeeState.data?.firstOrderBaseDeliveryDiscountAmount ?? 0;

  const stickyBreakdown = useMemo((): CheckoutStickyBreakdownLine[] => {
    const lines: CheckoutStickyBreakdownLine[] = [
      {
        label: t('client.placeOrder.summary.subtotal', 'Subtotal'),
        value: formatCatalogMoney(lineSubtotal, currency),
      },
    ];

    if (fulfillment === 'pickup') {
      // Pickup has no delivery fee; don't show a "Waived" line.
    } else if (fulfillment === 'shipping') {
      if (shouldShowDeliveryFeeRow(deliveryAmount, { loading: preflightLoading })) lines.push({
        label: t('client.placeOrder.summary.shippingFee', 'Shipping fee'),
        value:
          preflightLoading
            ? '…'
            : formatCatalogMoney(deliveryAmount, currency),
      });
    } else if (deliveryFeeState.loading) {
      lines.push({
        label: t('client.placeOrder.summary.deliveryFee', 'Delivery fee'),
        value: '…',
        tone: 'secondary',
      });
    } else if (deliveryAddressMissing) {
      lines.push({
        label: t('client.placeOrder.summary.deliveryFee', 'Delivery fee'),
        value: t('client.placeOrder.summary.deliveryFeePending', 'Add address'),
        tone: 'secondary',
      });
    } else if (deliveryFeeState.error) {
      lines.push({
        label: t('client.placeOrder.summary.deliveryFee', 'Delivery fee'),
        value: t('client.placeOrder.summary.deliveryFeeError', 'Unable to calculate'),
        tone: 'secondary',
      });
    } else if (deliveryFeeState.data?.deliveryFeeWaived) {
      const before = Number(deliveryFeeState.data.deliveryFeeBeforeWaiver) || 0;
      lines.push({
        label: t('client.placeOrder.summary.deliveryFee', 'Delivery fee'),
        value: t('client.placeOrder.summary.deliveryFeeWaived', 'Waived'),
        strike: before > 0 ? formatCatalogMoney(before, currency) : undefined,
        tone: 'success',
      });
    } else if (shouldShowDeliveryFeeRow(deliveryAmount)) {
      // Delivery is 0 (eat-in, free delivery): leave the row out.
      lines.push({
        label: t('client.placeOrder.summary.deliveryFee', 'Delivery fee'),
        value: formatCatalogMoney(deliveryAmount, currency),
      });
    }

    if (showFirstDeliveryDiscount && firstDeliveryDiscountAmount > 0) {
      lines.push({
        label: t('client.placeOrder.summary.firstDeliveryDiscount', 'First delivery discount'),
        value: `−${formatCatalogMoney(firstDeliveryDiscountAmount, currency)}`,
        tone: 'success',
      });
    }

    if (serviceFee > 0) {
      lines.push({
        label: t('checkout.serviceFee', 'Service fee'),
        hint:
          cashAtPickupActive || cashAtDeliveryActive
            ? undefined
            : t('checkout.serviceFeeHint', 'Helps us run secure checkout'),
        value: formatCatalogMoney(serviceFee, currency),
        tone: 'secondary',
      });
    }

    if (discountAmount > 0) {
      lines.push({
        label: t('client.placeOrder.summary.discount', 'Discount'),
        value: `−${formatCatalogMoney(discountAmount, currency)}`,
        tone: 'success',
      });
    }

    const credit = appliedPurchaseCredit({
      itemSubtotal: lineSubtotal,
      orderTotal: grandTotal,
      creditTotal: preflightConfig?.purchase_credits?.total ?? 0,
      depositNow: depositAmount,
    });
    if (credit.applied > 0) {
      lines.push({
        label: t('accounts.purchaseCredits.appliedLine', 'Store credit'),
        value: `−${formatCatalogMoney(credit.applied, currency)}`,
        tone: 'success',
      });
    }

    const amountAfterCredit = Number(
      ((credit.applied > 0 ? credit.remaining : grandTotal) + serviceFee).toFixed(2)
    );
    const dueNow =
      depositAmount != null && depositAmount > 0 ? depositAmount : amountAfterCredit;
    lines.push({
      label:
        depositAmount != null && depositAmount > 0
          ? t('deposit.dueNow', 'Due now')
          : preflightConfig?.tax_notice === 'calculated_at_checkout'
            ? t('checkout.totalBeforeTax', 'Total (before tax)')
            : t('client.placeOrder.summary.total', 'Total'),
      value: formatCatalogMoney(dueNow, currency),
      tone: 'emphasize',
    });

    if (depositAmount != null && depositAmount > 0) {
      lines.push({
        label: t('deposit.dueLater', 'Due later'),
        value: formatCatalogMoney(
          credit.applied > 0
            ? Number((credit.dueAtFulfillment + serviceFee).toFixed(2))
            : Math.max(0, grandTotal + serviceFee - depositAmount),
          currency
        ),
        tone: 'secondary',
      });
    }

    return lines;
  }, [
    currency,
    deliveryAddressMissing,
    deliveryAmount,
    deliveryFeeState.data,
    deliveryFeeState.error,
    deliveryFeeState.loading,
    depositAmount,
    discountAmount,
    firstDeliveryDiscountAmount,
    fulfillment,
    grandTotal,
    lineSubtotal,
    cashAtPickupActive,
    cashAtDeliveryActive,
    serviceFee,
    preflightConfig?.purchase_credits?.total,
    preflightConfig?.tax_notice,
    preflightLoading,
    showFirstDeliveryDiscount,
    t,
  ]);

  const fulfillmentChoice = (
    <PlaceOrderFulfillmentChoice
      value={fulfillment}
      onChange={chooseFulfillment}
      deliveryHidden={!deliveryOffered}
      deliveryDisabledReason={t(
        'client.placeOrder.deliveryUnavailable',
        'Delivery is currently unavailable.'
      )}
      pickupAvailable={pickupEnabled}
      eatInAvailable={eatInAvailable}
      eatIn={eatIn}
      onEatInChange={setEatIn}
      shippingAvailable={shippingEnabled}
      pickupLocations={pickupLocations}
      deliveryPriceLabel={
        !deliveryAddressMissing && !deliveryFeeState.loading && !deliveryFeeState.error
          ? formatCatalogMoney(deliveryAmount, currency)
          : undefined
      }
      deliveryPriceLoading={fulfillment === 'delivery' && deliveryFeeState.loading}
      deliveryPriceHint={
        deliveryAddressMissing
          ? t(
              'client.placeOrder.deliveryPriceAddressRequired',
              'Choose an address to see the delivery price.'
            )
          : deliveryFeeState.error
            ? t('client.placeOrder.summary.deliveryFeeError', 'Unable to calculate')
            : undefined
      }
    />
  );
  const cardText = (key: string) => String(t(FULFILLMENT_CARDS_KEY + '.' + key));
  const cardConfig =
    preflightRequest &&
    !preflightLoading &&
    !addressCheckPending &&
    preflightResolvedKey === JSON.stringify(preflightRequest)
      ? preflightConfig
      : null;
  const cardAddress = item?.business_location?.address;
  const pickupCardAddress = cardAddress
    ? [cardAddress.address_line_1, cardAddress.city].filter(Boolean).join(', ')
    : item?.business_location?.name ?? '';
  const cardDeliveryFee = fulfillmentDeliveryFee({
    selected: fulfillment,
    hasAddress: Boolean(deliveryAddressId),
    savedAddress:
      dropOffAddressesForFulfillment(addresses, fulfillmentCountryIso, true).length > 0,
    loading:
      deliveryFeeState.loading ||
      (fulfillment === 'delivery' &&
        Boolean(deliveryAddressId) &&
        deliveryFeeState.resolvedKey !== deliveryFeeState.requestKey),
    error: deliveryFeeState.error,
    data: deliveryFeeState.data,
    format: (amount) => formatCatalogMoney(amount, currency),
    t,
  });
  const cardPayments = fulfillmentCardPayments({
    selected: fulfillment,
    config: cardConfig,
    isDiaspora: isDiaspora || isDiasporaEarly,
    isStripe: resolvedIsStripeRail,
    deliveryStatus: deliveryCheckStatus,
    pickupAmount: lineSubtotal,
  });
  const cardTiming = (method: 'pickup' | 'delivery') =>
    fulfillmentCardTiming({
      method,
      selected: fulfillment,
      config: cardConfig,
      food: isCookedFoodOrder,
      scheduledLabel: fulfillment === method ? deliveryWindowLabel : null,
      scheduledOnly: method === 'delivery' && deliveryCoverage.scheduledOnly,
      language: i18n.language,
      t,
    });

  const fulfillmentCards: FulfillmentCard[] = [];
  if (eatInAvailable) {
    for (const dineIn of [true, false]) {
      fulfillmentCards.push({
        key: dineIn ? 'eat-in' : 'take-out',
        method: 'pickup',
        icon: dineIn ? 'silverware-fork-knife' : 'shopping-outline',
        title: dineIn
          ? t('orders.eatIn.eatIn', 'Eat in')
          : t('orders.eatIn.takeOut', 'Take out'),
        benefit: cardText(dineIn ? 'eatInBenefit' : 'pickupBenefit'),
        price: cardText('noDeliveryFee'),
        priceIsProminent: true,
        free: true,
        lines: [
          { icon: 'clock-outline', text: cardTiming('pickup') },
          ...(pickupCardAddress
            ? [{ icon: 'map-marker-outline' as const, text: pickupCardAddress }]
            : []),
          ...(cardPayments.cashAtPickup
            ? [{ icon: 'wallet-outline' as const, text: cardText('cashPickup'), tone: 'payment' as const }]
            : []),
        ],
        selected: fulfillmentConfirmed && fulfillment === 'pickup' && eatIn === dineIn,
        onPress: () => {
          chooseFulfillment('pickup');
          setEatIn(dineIn);
        },
      });
    }
  } else if (pickupEnabled) {
    fulfillmentCards.push({
      key: 'pickup',
      method: 'pickup',
      icon: 'store-marker-outline',
      title: t('client.placeOrder.pickup', 'Pick it up'),
      benefit: cardText('pickupBenefit'),
      price: cardText('noDeliveryFee'),
      priceIsProminent: true,
      free: true,
      lines: [
        { icon: 'clock-outline', text: cardTiming('pickup') },
        ...(pickupCardAddress
          ? [{ icon: 'map-marker-outline' as const, text: pickupCardAddress }]
          : []),
        ...(cardPayments.cashAtPickup
          ? [{ icon: 'wallet-outline' as const, text: cardText('cashPickup'), tone: 'payment' as const }]
          : []),
      ],
      selected: fulfillmentConfirmed && fulfillment === 'pickup',
      onPress: () => chooseFulfillment('pickup'),
    });
  }
  if (deliveryOffered) {
    const deliveryLines: FulfillmentCardLine[] = [];
    if (deliveryKnownUnavailable) {
      const category = preflightConfig?.delivery_availability?.unavailable_category;
      deliveryLines.push({
        icon: 'alert-circle-outline',
        text: cardText(
          category === 'out_of_range'
            ? 'outOfRange'
            : category === 'no_agent'
              ? 'noAgent'
              : 'unavailable'
        ),
        tone: 'warning',
      });
    } else {
      deliveryLines.push({ icon: 'clock-outline', text: cardTiming('delivery') });
    }
    const deliveryAddressLine =
      fulfillment === 'delivery' && selectedAddress
        ? [selectedAddress.address_line_1, selectedAddress.city].filter(Boolean).join(', ')
        : cardText('chooseAddress');
    if (deliveryAddressLine) {
      deliveryLines.push({ icon: 'map-marker-outline', text: deliveryAddressLine });
    }
    if (cardPayments.payOnDelivery) {
      deliveryLines.push({
        icon: 'wallet-outline',
        text: cardText('payOnDelivery'),
        tone: 'payment',
      });
    }
    fulfillmentCards.push({
      key: 'delivery',
      method: 'delivery',
      icon: 'truck-delivery-outline',
      title: t('client.placeOrder.delivery', 'Get it delivered'),
      benefit: cardText('deliveryBenefit'),
      // Delivery stays selectable: availability depends on the address, and the
      // shopper must be able to choose or change that address after selecting it.
      price: deliveryKnownUnavailable ? undefined : cardDeliveryFee.text,
      priceIsProminent: cardDeliveryFee.known,
      free:
        cardDeliveryFee.known &&
        Boolean(
          deliveryFeeState.data?.deliveryFeeWaived ||
            Number(deliveryFeeState.data?.deliveryFee) === 0
        ),
      loading:
        fulfillment === 'delivery' &&
        Boolean(deliveryAddressId) &&
        !deliveryKnownUnavailable &&
        cardDeliveryFee.text === cardText('calculating'),
      lines: deliveryLines,
      selected: fulfillmentConfirmed && fulfillment === 'delivery',
      onPress: () => chooseFulfillment('delivery'),
    });
  }
  if (shippingEnabled) {
    const shippingFee = cardConfig?.groups?.[0]?.delivery_fee;
    const shippingKnown =
      fulfillment === 'shipping' &&
      shippingFee != null &&
      Number.isFinite(Number(shippingFee)) &&
      !preflightLoading;
    fulfillmentCards.push({
      key: 'shipping',
      method: 'shipping',
      icon: 'package-variant-closed',
      title: t('client.placeOrder.shipping', 'Ship to me'),
      benefit: cardText('shippingBenefit'),
      price: shippingKnown
        ? Number(shippingFee) === 0
          ? formatCatalogMoney(0, currency)
          : String(
              t(FULFILLMENT_CARDS_KEY + '.fee', {
                amount: formatCatalogMoney(Number(shippingFee), currency),
              })
            )
        : fulfillment === 'shipping'
          ? !deliveryAddressId
            ? cardText('feeAfterAddress')
            : preflightLoading
              ? cardText('calculating')
              : undefined
          : cardText('feeAfterSelection'),
      priceIsProminent: shippingKnown,
      lines: [],
      selected: fulfillmentConfirmed && fulfillment === 'shipping',
      onPress: () => chooseFulfillment('shipping'),
    });
  }

  const fulfillmentOptions = offeredFulfillmentCount({
    pickupAvailable: pickupEnabled,
    deliveryHidden: !deliveryOffered,
    shippingAvailable: shippingEnabled,
  });
  const scrollFulfillment =
    fulfillmentOptions === 0
      ? null
      : fulfillmentOptions === 1
        ? fulfillmentChoice
        : <PlaceOrderFulfillmentCards cards={fulfillmentCards} />;

  const imgs = item ? catalogOrderedImages(item) : [];
  const selectedVariant =
    variantId && !isShopperBaseVariantId(variantId)
      ? item?.item.item_variants?.find((v) => v.id === variantId)
      : undefined;
  const variantGallery = orderedVariantImages(selectedVariant)
    .map((img) => img.display_url?.trim() || img.image_url?.trim() || '')
    .filter((url) => url.length > 0);
  const thumb = variantGallery[0] ?? imgs[0]?.image_url ?? null;

  useEffect(() => {
    if (wizardPhase !== 'address' || !item) return;
    let cancelled = false;
    void (async () => {
      try {
        const addr = item.business_location?.address;
        if (!addr) {
          if (!cancelled) {
            setAddAddressForm({
              address_line_1: '',
              address_line_2: '',
              city: '',
              state: '',
              postal_code: '',
              country: '',
            });
          }
          return;
        }
        const aligned = await alignCatalogAddressToCscFields({
          city: addr.city,
          state: addr.state,
          country: addr.country,
          postal_code: addr.postal_code,
        });
        const hidePostal = isAfricanMarketCountry(aligned.country);
        if (!cancelled) {
          setAddAddressForm({
            address_line_1: '',
            address_line_2: '',
            city: aligned.city,
            state: aligned.state,
            country: aligned.country,
            postal_code: hidePostal ? '' : (addr.postal_code?.trim() ?? ''),
          });
        }
      } catch {
        if (!cancelled) {
          setAddAddressForm({
            address_line_1: '',
            address_line_2: '',
            city: '',
            state: '',
            postal_code: '',
            country: '',
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [wizardPhase, item?.id]);


  const ageConfirmationMissing = Boolean(preflightConfig?.requires_age_confirmation) && !ageConfirmed;
  const canSubmit = useMemo(() => {
    if (!item || submitting) return false;
    if (ageConfirmationMissing) return false;
    if (!fulfillmentConfirmed) return false;
    const variantOk = dbVariants.length === 0 || !!variantId;
    const addrOk = fulfillment === 'pickup' || !!deliveryAddressId;
    const qtyOk = quantity >= minQ && quantity <= maxQ;
    const scheduleOk = !fulfillmentNeedsWindow(fulfillment) || deliveryScheduleOk;
    if (checkoutBlocker) return false;
    if (preflightRequest && preflightLoading) return false;
    if (stripeDeliveryAddressIncomplete) return false;
    if (fulfillment === 'delivery' && deliveryAddressCheckBlocks(deliveryCheckStatus)) return false;
    if (fulfillment === 'shipping' && (!preflightConfig || !shippingEligible)) {
      return false;
    }
    
    if (isRecipientDraftIncomplete(someoneElseReceiving, recipient)) return false;
    if (inlinePhone.missing || inlinePhone.show) return false;

    return variantOk && addrOk && qtyOk && scheduleOk;
  }, [
    ageConfirmationMissing,
    deliveryAddressId,
    checkoutBlocker,
    deliveryScheduleOk,
    deliveryCheckStatus,
    fulfillment,
    fulfillmentConfirmed,
    item,
    maxQ,
    minQ,
    preflightConfig,
    preflightLoading,
    preflightRequest,
    quantity,
    shippingEligible,
    stripeDeliveryAddressIncomplete,
    submitting,
    variantId,
    dbVariants.length,
    someoneElseReceiving,
    recipient,
    needsLinkedMoMoPhone,
    linkedMoMo.selectedPhoneId,
    inlinePhone.missing,
    inlinePhone.show,
    inlinePhone.phonePayload,
    inlinePhone.requirePhone,
  ]);

  const canContinueReceive = useMemo(() => {
    if (!item || submitting) return false;
    if (!fulfillmentConfirmed) return false;
    const variantOk = dbVariants.length === 0 || !!variantId;
    const addrOk = fulfillment === 'pickup' || !!deliveryAddressId;
    const qtyOk = quantity >= minQ && quantity <= maxQ;
    const scheduleOk = !fulfillmentNeedsWindow(fulfillment) || deliveryScheduleOk;
    if (checkoutBlocker) return false;
    if (preflightRequest && preflightLoading) return false;
    if (stripeDeliveryAddressIncomplete) return false;
    if (fulfillment === 'delivery' && deliveryAddressCheckBlocks(deliveryCheckStatus)) return false;
    if (fulfillment === 'shipping' && (!preflightConfig || !shippingEligible)) {
      return false;
    }
    if (isRecipientDraftIncomplete(someoneElseReceiving, recipient)) return false;
    return variantOk && addrOk && qtyOk && scheduleOk;
  }, [
    checkoutBlocker,
    dbVariants.length,
    deliveryAddressId,
    deliveryCheckStatus,
    deliveryScheduleOk,
    fulfillment,
    fulfillmentConfirmed,
    item,
    maxQ,
    minQ,
    preflightConfig,
    preflightLoading,
    preflightRequest,
    quantity,
    recipient,
    shippingEligible,
    someoneElseReceiving,
    stripeDeliveryAddressIncomplete,
    submitting,
    variantId,
  ]);

  const locatingDelivery =
    fulfillmentNeedsAddress(fulfillment) &&
    addressesForDelivery.length === 0 &&
    !captureRecipientAddress &&
    (currentLocation.status === 'idle' || currentLocation.status === 'resolving');

  const stickyReasonInput = {
    recipientIncomplete: isRecipientDraftIncomplete(someoneElseReceiving, recipient),
    recipientAddressMissing: captureRecipientAddress && !deliveryAddressId,
    momoMissing: inlinePhone.missing || inlinePhone.show,
    blockerCode: checkoutBlocker?.code,
    blockerMessage:
      getCashAtPickupBlockerCopy(checkoutBlocker, t)?.body ??
      preflightBlockerText(checkoutBlocker, t, item?.business_location?.business?.name),
    addressMissing: deliveryAddressMissing && !captureRecipientAddress && !locatingDelivery,
    windowMissing: fulfillmentNeedsWindow(fulfillment) && !deliveryScheduleOk,
    loading: Boolean(preflightRequest && preflightLoading) || currentLocation.status === 'resolving',
    recipientIncompleteText: t('diaspora.selectRecipientToPay', 'Select a recipient before paying'),
    recipientAddressText: t(
      'diaspora.selectRecipientAddressToPay',
      'Add the recipient’s delivery address before paying'
    ),
    momoText: t('checkout.linkMoMoRequired', 'Link a Mobile Money number to continue.'),
    addressText:
      currentLocation.status === 'denied'
        ? t('orders.currentLocationDenied', 'Location access was denied')
        : currentLocation.status === 'failed'
          ? t(
              'orders.currentLocationFailed',
              'Could not use your current location. Add an address instead.'
            )
          : t(
              'client.placeOrder.noAddresses',
              'Add an address in your profile to place a delivery order.'
            ),
    windowText: t('client.placeOrder.deliveryWindow.pickSlot', 'Select a time slot'),
    loadingText:
      currentLocation.status === 'resolving'
        ? t('orders.currentLocationResolving', 'Finding your current location…')
        : t('checkout.resolving', 'Preparing your checkout…'),
  };
  const stickyDisabledReason =
    checkoutStep === 'receive'
      ? checkoutReceiveDisabledReason(stickyReasonInput)
      : (checkoutReviewDisabledReason(stickyReasonInput) ??
        (ageConfirmationMissing
          ? t('checkout.alcoholAge.required', 'Confirm you’re of legal drinking age to continue')
          : undefined));
  const windowSectionVisible = checkoutWindowSectionVisible({
    confirmed: fulfillmentConfirmed,
    fulfillment,
    country:
      fulfillment === 'pickup'
        ? item?.business_location?.address?.country
        : selectedAddress?.country,
    state:
      fulfillment === 'pickup'
        ? item?.business_location?.address?.state
        : selectedAddress?.state,
  });
  const windowStickyText = checkoutWindowStickyText({
    needsChoice: fulfillmentNeedsWindow(fulfillment) && !deliveryScheduleOk,
    windowLabel: deliveryWindowLabel,
    asapTitle:
      fulfillment === 'pickup'
        ? t('client.placeOrder.deliveryWindow.asapPickupTitle', 'Pick up as soon as possible')
        : t('client.placeOrder.deliveryWindow.asapTitle', 'Deliver as soon as possible'),
    etaLine: checkoutEtaLine(
      preflightConfig?.estimated_ready_at,
      preflightConfig?.estimated_fulfill_by,
      (eta) => t('client.placeOrder.deliveryWindow.asapEta', 'Usually ready {{eta}}', { eta }),
      i18n.language
    ),
    missingLabel: t('client.placeOrder.deliveryWindow.pickSlot', 'Select a time slot'),
  });

  const goToReceiveStep = useCallback(() => {
    setCheckoutStep('receive');
    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ y: 0, animated: true });
    });
  }, []);

  const goToReviewStep = useCallback(() => {
    setCheckoutStep('review');
    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ y: 0, animated: true });
    });
  }, []);

  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', (event) => {
      if (checkoutStep !== 'review') return;
      // Do not block RESET after Stripe/MoMo success — only header/gesture back.
      if (!isCheckoutBackNavigation(event.data.action.type)) return;
      event.preventDefault();
      goToReceiveStep();
    });
    return unsubscribe;
  }, [checkoutStep, goToReceiveStep, navigation]);

  const fulfillmentMethodLabel = useMemo(() => {
    if (fulfillment === 'pickup') {
      if (eatInAvailable && eatIn) {
        return t('orders.eatIn.eatIn', 'Eat in');
      }
      if (eatInAvailable) {
        return t('orders.eatIn.takeOut', 'Take out');
      }
      return t('client.placeOrder.pickup', 'Pick it up');
    }
    if (fulfillment === 'shipping') {
      return t('client.placeOrder.shipping', 'Ship to me');
    }
    return t('client.placeOrder.delivery', 'Get it delivered');
  }, [eatIn, eatInAvailable, fulfillment, t]);

  const choiceSummaryRows = useMemo(() => {
    const rows: { key: string; label: string; value: string }[] = [
      {
        key: 'quantity',
        label: t('client.placeOrder.review.quantity', 'Quantity'),
        value: String(quantity),
      },
      {
        key: 'method',
        label: t('client.placeOrder.review.method', 'How you get it'),
        value: fulfillmentMethodLabel,
      },
    ];
    if (fulfillmentNeedsAddress(fulfillment) && selectedAddress) {
      rows.push({
        key: 'address',
        label: t('client.placeOrder.review.address', 'Address'),
        value: [selectedAddress.address_line_1, selectedAddress.city, selectedAddress.state, selectedAddress.country]
          .filter(Boolean)
          .join(', '),
      });
    }
    if (windowSectionVisible) {
      rows.push({
        key: 'slot',
        label: t('client.placeOrder.review.time', 'Time'),
        value: windowStickyText,
      });
    }
    return rows;
  }, [
    fulfillment,
    fulfillmentMethodLabel,
    quantity,
    selectedAddress,
    t,
    windowSectionVisible,
    windowStickyText,
  ]);

  const onSubmit = useCallback(async () => {
    if (!item || submitting || !canSubmit) return;
    setSnack(null);
    const orderVariantId = toOrderItemVariantId(variantId);
    const line: CreateOrderPayload['items'][0] = {
      business_inventory_id: item.id,
      quantity,
      ...(orderVariantId ? { item_variant_id: orderVariantId } : {}),
    };
    const recipientPayload = buildRecipientPayload(someoneElseReceiving, recipient);
    
    const body: CreateOrderPayload = {
      items: [line],
      fulfillment_method: fulfillment,
      ...(fulfillment === 'pickup' && eatIn && eatInAvailable ? { eat_in: true } : {}),
      ...(fulfillmentNeedsAddress(fulfillment) ? { delivery_address_id: deliveryAddressId } : {}),
      ...(fulfillmentNeedsWindow(fulfillment) && deliveryWindow
        ? { delivery_window: deliveryWindow }
        : {}),
      ...(instructions.trim() ? { special_instructions: instructions.trim() } : {}),
      ...(preflightConfig?.requires_age_confirmation && ageConfirmed
        ? { alcohol_age_confirmed: true }
        : {}),
      payment_timing: cashAtDeliveryActive ? 'pay_at_delivery' : payTiming,
      ...(cashAtPickupActive
        ? { payment_method: 'cash_at_pickup' as const }
        : cashAtDeliveryActive
          ? { payment_method: 'cash_at_delivery' as const }
          : {}),
      ...(!cashAtPickupActive && !cashAtDeliveryActive && !resolvedIsStripeRail
        ? inlinePhone.phonePayload ??
          (linkedMoMo.selectedPhoneId
            ? { mobile_payment_phone_id: linkedMoMo.selectedPhoneId }
            : {})
        : {}),
      ...(discountCode.appliedCode ? { discount_code: discountCode.appliedCode } : {}),
      ...(recipientPayload ? { recipient: recipientPayload } : {}),
    };

    const outcome = await placeSingleOrder({
      payload: body,
      resolvedConfig: preflightConfig ?? (resolvedIsStripeRail ? { checkout_method: 'STRIPE' } as any : null),
    });

    if (outcome.type === 'busy') return;
    if (outcome.type === 'cancelled') {
      setSnack(
        t('client.placeOrder.payment.paymentCancelled', 'Payment cancelled. Your order is awaiting payment.')
      );
      return;
    }
    if (outcome.type === 'error') {
      // #594: coverage can vanish between preflight and create; refresh so the
      // screen shows the current options (usually the unavailable copy). The
      // covered-slot block reconciles its own selection against the new slots.
      if (outcome.code === 'PHONE_NUMBER_REQUIRED') {
        inlinePhone.requirePhone();
        setSnack(t('checkoutInlinePhone.required', 'Add a phone number to place your order.'));
        return;
      }
      if (outcome.code === 'DELIVERY_UNAVAILABLE') {
        void refetchPreflight();
      }
      if (
        outcome.code === 'MERCHANT_PAUSED' ||
        outcome.code === 'MERCHANT_NOT_ACCEPTING_ORDERS' ||
        outcome.code === 'MERCHANT_CLOSED' ||
        /merchant is (currently )?closed/i.test(outcome.message || '')
      ) {
        setSnack(
          translateCheckoutBlocker(
            outcome.code === 'MERCHANT_PAUSED' ||
              outcome.code === 'MERCHANT_NOT_ACCEPTING_ORDERS'
              ? outcome.code
              : 'MERCHANT_CLOSED',
            t, item?.business_location?.business?.name
          ) ?? t('client.placeOrder.error', 'Could not place order.')
        );
        return;
      }
      if (outcome.code === 'MIXED_COMMISSION_PRICING_MODES') {
        setSnack(
          t(
            'client.placeOrder.mixedCommissionPricingModes',
            'Your cart contains items from locations with different pricing models. Please place separate orders for each location.'
          )
        );
        return;
      }
      setSnack(
        translateCheckoutBlocker(outcome.code, t) ??
          (outcome.message || t('client.placeOrder.error', 'Could not place order.'))
      );
      return;
    }

    // Navigate on the create response (authoritative), not the possibly stale preflight (G15).
    const createdPayAfter = resolveCreatedPayAfter([
      { pay_after_merchant_confirm: 'payAfterConfirm' in outcome ? outcome.payAfterConfirm : false },
    ]);
    if (fulfillment === 'pickup') {
      checkoutAnalytics.orderCreatedPickup({
        checkout_mode: 'single',
        order_count: 1,
      });
    }

    const orderNumber = outcome.orderNumbers[0] ?? '';
    // Navigate to MoMo waiting screen for:
    // 1. Deposit orders (deposit collect initiated), OR
    // 2. Pay_now full-pay MoMo orders
    // Non-deposit PAD/PAP MoMo must NOT enter await (would poll-timeout).
    // Cooked-food MoMo stays unpaid until the kitchen confirms and sends the request.
    const momoWaitingRequired =
      !createdPayAfter &&
      !cashAtDeliveryActive &&
      !resolvedIsStripeRail &&
      outcome.type === 'pending' &&
      outcome.paymentRail === 'mobile_money' &&
      (outcome.isDepositOrder === true || payTiming === 'pay_now');
    if (momoWaitingRequired) {
      const phoneE164 =
        inlinePhone.saved?.e164 ?? linkedMoMo.linkedPhone?.phone_e164 ?? (meUser?.phone_number ?? '').trim();
      navigation.reset({
        index: 1,
        routes: [
          { name: 'ClientMainTabs' },
          {
            name: 'MobileMoneyAwaitingPayment',
            params: {
              orderIds: outcome.orderIds,
              phoneE164,
              source: 'checkout',
              orderNumbers: outcome.orderNumbers,
              fulfillment,
              // Only pass isDepositOrder=true for deposits (enables Back-to-checkout fail UX)
              // Pay_now full-pay gets Nest retry + onEditPhone
              isDepositOrder: outcome.isDepositOrder === true ? true : undefined,
              depositAmount: depositAmount || undefined,
              amountDue: amountDueAfterDeposit ?? undefined,
              currency,
              checkoutReturn: {
                to: 'place-order',
                inventoryItemId,
                ...(initialVariantId
                  ? { variantId: initialVariantId }
                  : toOrderItemVariantId(variantId)
                    ? { variantId: toOrderItemVariantId(variantId) }
                    : {}),
              },
            },
          },
        ],
      });
      return;
    }

    const cardAuthorized = outcome.type === 'success' && !!outcome.cardAuthorized;
    // Cooked-food MoMo: unpaid until kitchen confirm + payment request.
    const paymentCompleted =
      outcome.type === 'success' && !cardAuthorized && !createdPayAfter;
    navigation.reset({
      index: 1,
      routes: [
        { name: 'ClientMainTabs' },
        {
          name: 'OrderPlacedSuccess',
          params: {
            orderNumbers: [orderNumber],
            orderIds: outcome.orderIds,
            paymentTiming: cashAtDeliveryActive ? 'pay_at_delivery' : cashAtPickupActive ? 'pay_at_pickup' : payTiming,
            paymentCompleted,
            cardAuthorized,
            fulfillment,
            cookedFoodPayAfterConfirm: createdPayAfter,
            payAfterCopyVariant: payAfterCopyVariantForPreflight(preflightConfig),
          },
        },
      ],
    });
  }, [
    refetchPreflight,
    ageConfirmed,
    deliveryAddressId,
    canSubmit,
    submitting,
    discountCode.appliedCode,
    deliveryWindow,
    fulfillment,
    eatIn,
    eatInAvailable,
    instructions,
    resolvedIsStripeRail,
    item,
    meUser?.phone_number,
    navigation,
    linkedMoMo.selectedPhoneId,
    inlinePhone.missing,
    inlinePhone.show,
    inlinePhone.phonePayload,
    inlinePhone.requirePhone,
    linkedMoMo.linkedPhone?.phone_e164,
    inlinePhone.saved?.e164,
    payTiming,
    cashAtDeliveryActive,
    cashAtPickupActive,
    placeSingleOrder,
    preflightConfig,
    quantity,
    t,
    variantId,
    depositAmount,
    amountDueAfterDeposit,
    currency,
    inventoryItemId,
    initialVariantId,
  ]);

  useContinueAfterPhoneSave(
    inlinePhone.pending,
    inlinePhone.setPending,
    canSubmit,
    submitting,
    onSubmit
  );

  if (itemLoading) {
    return (
      <View style={[styles.center, { backgroundColor: colors.pageBackground }]}>
        <ActivityIndicator size="large" color={colors.primary.main} />
        <Text style={[typography.body2, { color: colors.text.secondary, marginTop: spacing.md }]}>
          {t('client.placeOrder.loading', 'Loading…')}
        </Text>
      </View>
    );
  }

  if (itemError || !item) {
    return (
      <View style={[styles.center, { backgroundColor: colors.pageBackground, padding: spacing.lg }]}>
        <Text style={[typography.body1, { color: colors.error.main, textAlign: 'center' }]}>
          {itemError || t('public.items.detail.notFound', 'Item not found')}
        </Text>
        <Button mode="contained-tonal" onPress={() => navigation.goBack()} style={{ marginTop: spacing.md }}>
          {t('public.items.detail.goBack', 'Back')}
        </Button>
      </View>
    );
  }

  if (wizardPhase === 'loading') {
    return (
      <View style={[styles.center, { backgroundColor: colors.pageBackground }]}>
        <ActivityIndicator size="large" color={colors.primary.main} />
        <Text style={[typography.body2, { color: colors.text.secondary, marginTop: spacing.md }]}>
          {t('client.placeOrder.wizard.preparing', 'Preparing checkout…')}
        </Text>
      </View>
    );
  }

  if (wizardPhase === 'address') {
    return (
      <KeyboardAvoidingView
        style={{ flex: 1, backgroundColor: colors.pageBackground }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={keyboardVerticalOffset}
      >
        <PlaceOrderAddressStep
          form={addAddressForm}
          onChange={setAddAddressForm}
          saving={addAddressSaving}
          locating={currentLocation.status === 'resolving'}
          locationDenied={currentLocation.status === 'denied'}
          onUseCurrentLocation={
            isDiaspora ? undefined : () => void currentLocation.resolve()
          }
          onContinue={() => void submitAddAddress()}
        />
        <Snackbar visible={!!snack} onDismiss={() => setSnack(null)} duration={4000}>
          {snack}
        </Snackbar>
      </KeyboardAvoidingView>
    );
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.pageBackground }}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={keyboardVerticalOffset}
    >
      <ScrollView
        ref={scrollRef}
        {...keyboardAwareScrollProps}
        style={{ flex: 1 }}
        contentContainerStyle={{
          padding: spacing.md,
          paddingBottom: spacing.md,
        }}
      >
        <CheckoutProgressStepper
          steps={[
            { key: 'buy', label: t('checkout.progress.buy', 'Item') },
            { key: 'checkout', label: t('checkout.progress.receive', 'Pickup or delivery') },
            { key: 'pay', label: t('checkout.progress.review', 'Review') },
          ]}
          currentStep={checkoutStep === 'review' ? 'pay' : 'checkout'}
        />

        {checkoutStep === 'receive' &&
        (checkoutBlocker?.code === 'MERCHANT_PAUSED' ||
          checkoutBlocker?.code === 'MERCHANT_NOT_ACCEPTING_ORDERS') ? (
          <NoticeBanner
            tone="warning"
            icon="pause-circle-outline"
            message={preflightBlockerText(checkoutBlocker, t, item?.business_location?.business?.name) ?? ''}
            style={{ marginVertical: spacing.sm }}
          />
        ) : null}

        {checkoutStep === 'receive' ? (
          <>
            {fulfillmentConfirmed && isDiaspora ? (
              <>
                <DiasporaCheckoutBanner
                  diaspora={diasporaContext}
                  style={{ marginBottom: spacing.sm }}
                />

                <RecipientPicker
                  recipient={recipient}
                  onChange={setRecipient}
                  onSavedSelectionChange={onSavedRecipientSelection}
                  country={sellerCountry}
                  defaultCountryCode={
                    sellerCountry && (sellerCountry === 'CM' || sellerCountry === 'GA')
                      ? (sellerCountry as CountryCode)
                      : undefined
                  }
                  disabled={submitting}
                  style={{ marginBottom: spacing.sm }}
                />
              </>
            ) : null}

            {fulfillmentConfirmed &&
            fulfillmentNeedsAddress(fulfillment) &&
            sendingOrderHome &&
            !hideShopperAddressBook ? (
              <>
                <PlaceOrderDeliveryAddressBlock
                  addresses={addressesForDelivery}
                  selectedId={deliveryAddressId}
                  onSelect={selectDeliveryAddress}
                  loading={addrLoading}
                  error={addrError}
                  onRetry={() => void refetchAddresses()}
                  onAddAddress={openAddAddressModal}
                  currentLocationStatus={currentLocation.status}
                  warnIncomplete={resolvedIsStripeRail}
                  title={recipientAddressTitle}
                  helperText={t(
                    'diaspora.recipientAddressHelp',
                    'Enter the address where the recipient will receive this order. We share it with the delivery agent.'
                  )}
                  emptyMessage={t(
                    'diaspora.recipientAddressEmpty',
                    'Add the recipient’s delivery address in the destination country.'
                  )}
                  addCta={t('diaspora.addRecipientAddress', 'Add recipient address')}
                />
                {stripeDeliveryAddressIncomplete ? (
                  <NoticeBanner
                    style={{ marginBottom: spacing.sm }}
                    tone="warning"
                    icon="map-marker-alert-outline"
                    message={t(
                      'checkout.incompleteAddress.banner',
                      'Your delivery address is incomplete. Add city, region, and postal code to continue with card payment.'
                    )}
                    actionLabel={t('checkout.incompleteAddress.cta', 'Complete address')}
                    onAction={openCompleteSelectedAddress}
                  />
                ) : null}
              </>
            ) : null}

            <PlaceOrderSummaryCard
              thumb={thumb}
              itemName={item.item.name}
              storeName={item.business_location?.name ?? ''}
              currency={currency}
              unitMoney={unitMoney}
              afterTax={itemAfterTax}
              quantity={quantity}
              subtotal={lineSubtotal}
              fulfillment={fulfillment}
              fulfillmentPending={!fulfillmentConfirmed}
              deliveryFeeLoading={
                fulfillment === 'shipping' ? preflightLoading : deliveryFeeState.loading
              }
              deliveryFeeError={
                fulfillment === 'shipping' ? null : deliveryFeeState.error
              }
              deliveryAddressMissing={deliveryAddressMissing}
              deliveryAmount={deliveryAmount}
              deliveryFullBefore={deliveryFullBefore}
              showFirstDeliveryDiscount={showFirstDeliveryDiscount}
              firstDeliveryDiscountAmount={firstDeliveryDiscountAmount}
              discountDraft={discountCode.draft}
              onDiscountDraftChange={discountCode.setDraft}
              onApplyDiscount={discountCode.apply}
              onClearDiscount={discountCode.clear}
              discountLoading={discountCode.loading}
              discountError={discountCode.error}
              appliedDiscountCode={discountCode.appliedCode}
              discountPercentage={discountCode.percentage}
              discountAmount={discountAmount}
              grandTotal={Number((grandTotal + serviceFee).toFixed(2))}
              serviceFee={serviceFee}
              hideServiceFeeHint={cashAtPickupActive || cashAtDeliveryActive}
              depositAmount={depositAmount}
              showDepositBreakdown={depositAmount != null && depositAmount > 0}
              showTaxAtCheckoutNotice={
                preflightConfig?.tax_notice === 'calculated_at_checkout'
              }
              hideFinancialSummary
              hideCoupon
            />

            {scrollFulfillment ? (
              <View style={{ marginBottom: spacing.sm }}>{scrollFulfillment}</View>
            ) : null}

            {variants.length > 0 && item ? (
              <View style={[styles.block, { borderColor: colors.divider, backgroundColor: colors.surface, borderRadius: borderRadius.md }]}>
                <VariantOptionPicker
                  variants={variants}
                  value={variantId}
                  onChange={setVariantId}
                  listingSellingPrice={item.selling_price}
                  priceOverrides={item.variant_price_overrides}
                  hasActiveDeal={item.hasActiveDeal}
                  originalPrice={item.original_price}
                  discountedPrice={item.discounted_price}
                  currency={item.item.currency || 'XAF'}
                />
              </View>
            ) : null}

            <View style={[styles.block, { borderColor: colors.divider, backgroundColor: colors.surface, borderRadius: borderRadius.md }]}>
              <Text variant="titleSmall" style={{ marginBottom: spacing.sm }}>
                {t('client.placeOrder.quantity', 'Quantity')}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <IconButton icon="minus" mode="outlined" disabled={quantity <= minQ} onPress={() => setQuantity((q) => Math.max(minQ, q - 1))} />
                <Text variant="titleMedium" style={{ minWidth: 32, textAlign: 'center' }}>
                  {quantity}
                </Text>
                <IconButton icon="plus" mode="outlined" disabled={quantity >= maxQ} onPress={() => setQuantity((q) => Math.min(maxQ, q + 1))} />
                <Text variant="bodySmall" style={{ color: colors.text.secondary, flex: 1 }}>
                  {t('client.placeOrder.quantityHint', 'Max {{max}} available', { max: maxQ })}
                </Text>
              </View>
            </View>


            {windowSectionVisible && fulfillment === 'pickup' ? (
              <GuidedCheckoutCard
                title={t(
                  'client.placeOrder.deliveryWindow.pickupTitle',
                  'When will you pick up your order?'
                )}
              >
                <PlaceOrderDeliveryWindowBlock
                  countryCode={item.business_location?.address?.country?.trim() ?? ''}
                  stateCode={item.business_location?.address?.state?.trim() ?? ''}
                  enabled={Boolean(
                    item.business_location?.address?.country?.trim() &&
                      item.business_location?.address?.state?.trim()
                  )}
                  fulfillment="pickup"
                  businessLocationId={item.business_location?.id ?? ''}
                  scheduleRequired={!!preflightConfig?.schedule_required}
                  allowSchedule={preflightConfig?.schedule_allowed !== false && !isFoodCatalogItem(item)}
                  payAfterConfirm={isCookedFoodMoMoPayAfter}
                  payAfterCopyVariant={payAfterCopyVariantForPreflight(preflightConfig)}
                  estimatedReadyAt={preflightConfig?.estimated_ready_at}
                  estimatedFulfillBy={preflightConfig?.estimated_fulfill_by}
                  opensAt={preflightConfig?.opens_at}
                  onReadyChange={onDwReadyChange}
                  onCommit={onDwCommit}
                  onLabelChange={onWindowLabel}
                />
              </GuidedCheckoutCard>
            ) : null}

            {fulfillmentConfirmed && fulfillmentNeedsAddress(fulfillment) && !sendingOrderHome ? (
              <View
                onLayout={(e) => {
                  deliveryAddressBlockY.current = e.nativeEvent.layout.y;
                }}
              >
              <PlaceOrderDeliveryAddressBlock
                addresses={addressesForDelivery}
                selectedId={deliveryAddressId}
                onSelect={selectDeliveryAddress}
                loading={addrLoading}
                error={addrError}
                onRetry={() => void refetchAddresses()}
                onAddAddress={openAddAddressModal}
                currentLocationStatus={currentLocation.status}
                onUseCurrentLocation={() => void currentLocation.resolve()}
                warnIncomplete={resolvedIsStripeRail}
                title={captureRecipientAddress ? recipientAddressTitle : undefined}
                helperText={
                  captureRecipientAddress
                    ? t(
                        'diaspora.recipientAddressHelp',
                        'Enter the address where the recipient will receive this order. We share it with the delivery agent.'
                      )
                    : undefined
                }
                emptyMessage={
                  captureRecipientAddress
                    ? t(
                        'diaspora.recipientAddressEmpty',
                        'Add the recipient’s delivery address in the destination country.'
                      )
                    : undefined
                }
                addCta={
                  captureRecipientAddress
                    ? t('diaspora.addRecipientAddress', 'Add recipient address')
                    : undefined
                }
              />
              </View>
            ) : null}

            {fulfillmentConfirmed && fulfillment === 'delivery' && !sendingOrderHome ? (
              <DeliveryAddressCheckNotice
                status={deliveryCheckStatus}
                category={preflightConfig?.delivery_availability?.unavailable_category}
                pickupAvailable={pickupEnabled}
                onChangeAddress={scrollToDeliveryAddress}
                onSwitchToPickup={switchToPickupFromUnavailable}
              />
            ) : null}


            {stripeDeliveryAddressIncomplete && !sendingOrderHome ? (
              <NoticeBanner
                style={{ marginBottom: spacing.sm }}
                tone="warning"
                icon="map-marker-alert-outline"
                message={t(
                  'checkout.incompleteAddress.banner',
                  'Your delivery address is incomplete. Add city, region, and postal code to continue with card payment.'
                )}
                actionLabel={t('checkout.incompleteAddress.cta', 'Complete address')}
                onAction={openCompleteSelectedAddress}
              />
            ) : null}

            {windowSectionVisible && fulfillment === 'delivery' && selectedAddress ? (
              <GuidedCheckoutCard
                title={t(
                  'client.placeOrder.deliveryWindow.title',
                  'When are you available for delivery?'
                )}
              >
                <PlaceOrderDeliveryWindowBlock
                  countryCode={selectedAddress.country?.trim() ?? ''}
                  stateCode={selectedAddress.state?.trim() ?? ''}
                  enabled={Boolean(selectedAddress.country?.trim() && selectedAddress.state?.trim())}
                  businessLocationId={item.business_location?.id ?? ''}
                  scheduleRequired={!!preflightConfig?.schedule_required}
                  allowSchedule={preflightConfig?.schedule_allowed !== false && !isFoodCatalogItem(item)}
                  payAfterConfirm={isCookedFoodMoMoPayAfter}
                  payAfterCopyVariant={payAfterCopyVariantForPreflight(preflightConfig)}
                  estimatedReadyAt={preflightConfig?.estimated_ready_at}
                  estimatedFulfillBy={preflightConfig?.estimated_fulfill_by}
                  opensAt={preflightConfig?.opens_at}
                  coveredSlots={deliveryCoverage.coveredSlots}
                  value={deliveryWindow}
                  onReadyChange={onDwReadyChange}
                  onCommit={onDwCommit}
                  onLabelChange={onWindowLabel}
                />
              </GuidedCheckoutCard>
            ) : null}
          </>
        ) : (
          <>
            <CheckoutChoiceSummary rows={choiceSummaryRows} onEdit={goToReceiveStep} />

            {fulfillmentConfirmed && fulfillment === 'pickup' && !isDiaspora ? (
              <CashAtPickupSelectorCard
                selectedMethod={cashAtPickupActive ? 'cash_at_pickup' : selectedPaymentMethod}
                onSelectMethod={setSelectedPaymentMethod}
                cashEligible={cashAtPickupEligible}
                cashOnlyMarket={cashOnlyMarket}
                hasActiveOnlineRail={hasActiveOnlineRail}
                onlineMethod={preflightConfig?.checkout_method}
                mobileMoneyAtPickup={payTiming === 'pay_at_pickup' && !isCookedFoodMoMoPayAfter}
                maxCashOrderAmount={preflightConfig?.max_cash_order_amount}
                currency={currency}
                blocker={isCashAtPickupBlockerCode(checkoutBlocker?.code) ? checkoutBlocker : null}
              />
            ) : null}

            {fulfillmentConfirmed &&
            fulfillment === 'delivery' &&
            !isDiaspora &&
            (preflightConfig?.checkout_method === 'MOBILE_MONEY' ||
              (!resolvedIsStripeRail &&
                (cashAtDeliveryEligible || cashAtDeliveryMaxExceeded))) ? (
              <CashAtDeliveryOptionCard
                value={cashAtDeliveryActive ? 'cash_at_delivery' : selectedPaymentMethod}
                onChange={setSelectedPaymentMethod}
                eligible={cashAtDeliveryEligible}
                maxExceeded={cashAtDeliveryMaxExceeded}
                maxOrderAmount={preflightConfig?.cash_at_delivery_max_order_amount}
                currency={currency}
                hasActiveOnlineRail={hasActiveOnlineRail}
                onlineMethod={preflightConfig?.checkout_method}
                mobileMoneyChoice={resolveMobileMoneyDeliveryChoice({
                  checkoutMethod: preflightConfig?.checkout_method,
                  isDiaspora,
                  payTiming,
                  payNowEnabled: momoPayNowDeliveryEnabled,
                  payAfterConfirm: isCookedFoodMoMoPayAfter,
                  hasDeposit: depositAmount != null && depositAmount > 0,
                })}
                onSelectMobileMoneyTiming={setPayTiming}
              />
            ) : null}

            {!cashAtDeliveryActive &&
            depositAmount != null &&
            depositAmount > 0 &&
            !isCookedFoodOrder &&
            !isDiaspora &&
            !resolvedIsStripeRail ? (
              <ReservationDepositExplainer
                depositAmount={depositAmount}
                currency={currency}
                minimumApplied={depositCopy.minimumApplied}
                percent={depositCopy.percent}
                style={{ marginBottom: spacing.sm }}
              />
            ) : null}

            {fulfillmentConfirmed && fulfillment === 'shipping' ? (
              <NoticeBanner
                style={{ marginBottom: spacing.sm }}
                tone="info"
                icon="package-variant-closed"
                message={t(
                  'client.placeOrder.shippingNotice',
                  'The seller ships this with a carrier. Pay now to place the order.'
                )}
              />
            ) : null}

            {fulfillmentConfirmed && isDiaspora ? (
              <NoticeBanner
                style={{ marginBottom: spacing.sm }}
                tone="info"
                icon="credit-card-outline"
                message={
                  fulfillment === 'pickup'
                    ? t(
                        'diaspora.paymentNoticePickup',
                        'Pay by card now. The order is complete once the recipient picks it up.'
                      )
                    : t(
                        'diaspora.paymentNoticeDelivery',
                        'Pay by card now. The order is complete once the recipient receives it.'
                      )
                }
              />
            ) : null}

            {fulfillmentConfirmed &&
            fulfillment === 'pickup' &&
            !isDiaspora &&
            !(item != null && isFoodCatalogItem(item) && !resolvedIsStripeRail) ? (
              <NoticeBanner
                style={{ marginBottom: spacing.sm }}
                tone="info"
                icon="store-check-outline"
                message={
                  resolvedIsStripeRail
                    ? t(
                        'client.placeOrder.pickupHintStripe',
                        'Pay securely by card when you place your order, then pick up at the store.'
                      )
                    : t('client.placeOrder.pickupHint', 'Pay when you pick up at the store.')
                }
              />
            ) : null}

            {fulfillmentConfirmed && isDiaspora && diasporaContext?.payer_charge_estimate ? (
              <View style={[styles.block, { borderColor: colors.divider, backgroundColor: colors.surface, borderRadius: borderRadius.md }]}>
                <PayerChargeSummary diaspora={diasporaContext} locale={t('common.locale', 'en')} />
              </View>
            ) : null}


            {fulfillmentConfirmed && preflightConfig && !cashAtPickupActive && !cashAtDeliveryActive ? (
              <>
                <View
                  style={[
                    styles.block,
                    styles.paymentMethodBlock,
                    { borderColor: colors.divider, backgroundColor: colors.surface, borderRadius: borderRadius.md },
                  ]}
                >
                  <PaymentMethodLockedRow
                    method={resolvedIsStripeRail ? 'stripe' : 'mobile_money'}
                    countryIsos={[sellerCountry]}
                  />
                </View>

                {inlinePhone.show ? (
                  <MobileCheckoutInlinePhone
                    defaultCountry={sellerCountry}
                    profilePhone={profilePhone}
                    suggestedPhone={linkedMoMo.linkedPhone?.phone_e164}
                    disabled={submitting}
                    onSaved={(phone) => {
                      setSnack(null);
                      inlinePhone.save(phone);
                    }}
                  />
                ) : !isDiaspora && !resolvedIsStripeRail ? (
                  <PlaceOrderPaymentBlock
                    isStripeRail={false}
                    profileLoading={profileLoading || linkedMoMo.phonesLoading}
                    profilePhone={profilePhone || inlinePhone.saved?.e164}
                    linkedPhone={inlinePhone.saved ? inlinePhone.saved.linked ?? linkedMoMo.linkedPhone : linkedMoMo.linkedPhone}
                    onChangePhonePress={linkedMoMo.openChangePhone}
                    onLinkProfilePress={() => void linkedMoMo.linkProfilePhone()}
                    linkingBusy={linkedMoMo.linkingBusy}
                    fulfillment={fulfillment}
                  />
                ) : null}
              </>
            ) : null}

            {couponExpanded || discountCode.appliedCode ? (
              <View style={[styles.block, { borderColor: colors.divider, backgroundColor: colors.surface, borderRadius: borderRadius.md }]}>
                <Text variant="titleSmall">{t('client.placeOrder.discountCode.label', 'Discount code')}</Text>
                <TextInput
                  mode="outlined"
                  value={discountCode.draft}
                  onChangeText={discountCode.setDraft}
                  style={{ marginTop: spacing.sm }}
                  autoCapitalize="characters"
                  autoCorrect={false}
                />
                <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm }}>
                  <Button mode="contained-tonal" onPress={() => void discountCode.apply()} loading={discountCode.loading}>
                    {t('client.placeOrder.discountCode.apply', 'Apply')}
                  </Button>
                  {discountCode.appliedCode ? (
                    <Button mode="text" onPress={discountCode.clear}>
                      {t('client.placeOrder.discountCode.clear', 'Clear')}
                    </Button>
                  ) : null}
                </View>
                {discountCode.error ? (
                  <Text style={{ color: colors.error.main, marginTop: spacing.xs }}>{discountCode.error}</Text>
                ) : null}
              </View>
            ) : (
              <View style={{ alignItems: 'flex-start', marginBottom: spacing.sm }}>
                <Button
                  mode="text"
                  compact
                  icon="ticket-percent-outline"
                  onPress={() => setCouponExpanded(true)}
                >
                  {t('client.placeOrder.discountCode.haveCoupon', 'Have a coupon?')}
                </Button>
              </View>
            )}

            <CheckoutDelayNotes groups={preflightConfig?.groups} style={{ marginBottom: spacing.sm }} />

            {preflightConfig?.requires_age_confirmation ? (
              <AlcoholAgeConfirmRow
                checked={ageConfirmed}
                onChange={setAgeConfirmed}
                disabled={submitting}
              />
            ) : null}

            <PlaceOrderSpecialInstructions
              value={instructions}
              onChangeText={setInstructions}
            />

            <View
              style={[
                styles.block,
                { borderColor: colors.divider, backgroundColor: colors.surface, borderRadius: borderRadius.md },
              ]}
            >
              <Text variant="titleSmall" style={{ marginBottom: spacing.sm }}>
                {t('client.placeOrder.review.receipt', 'Order total')}
              </Text>
              {stickyBreakdown.map((line) => (
                <View
                  key={`${line.label}-${line.value}`}
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    marginBottom: spacing.xs,
                    gap: spacing.sm,
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
                      {line.label}
                    </Text>
                    {line.hint ? (
                      <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
                        {line.hint}
                      </Text>
                    ) : null}
                  </View>
                  <Text
                    variant="bodySmall"
                    style={{
                      fontWeight: line.tone === 'emphasize' ? '800' : '600',
                      color:
                        line.tone === 'success'
                          ? colors.success.main
                          : line.tone === 'secondary'
                            ? colors.text.secondary
                            : colors.text.primary,
                    }}
                  >
                    {line.value}
                  </Text>
                </View>
              ))}
            </View>

            {checkoutBlocker &&
            checkoutBlocker.code !== 'COOKED_FOOD_STORE_CLOSED' ? (
              <NoticeBanner
                tone="error"
                icon="alert-circle-outline"
                message={
                  getCashAtPickupBlockerCopy(checkoutBlocker, t)?.body ??
                  preflightBlockerText(checkoutBlocker, t, item?.business_location?.business?.name) ??
                  ''
                }
                style={{ marginTop: spacing.sm }}
              />
            ) : null}
          </>
        )}
      </ScrollView>

      <View>
        {checkoutBlocker?.code === 'COOKED_FOOD_STORE_CLOSED' ? (
          <KitchenClosedStickyPanel
            details={checkoutBlocker.details}
            message={preflightBlockerText(checkoutBlocker, t)}
          />
        ) : checkoutStep === 'receive' ? (
          <CheckoutStickyActionBar
            label={t('client.placeOrder.review.continue', 'Continue')}
            total={stickyBreakdown.find((line) => line.tone === 'emphasize')?.value}
            totalLabel={stickyTotalLabel}
            onPress={() => {
              if (canContinueReceive) goToReviewStep();
            }}
            disabled={!canContinueReceive}
            disabledReason={stickyDisabledReason}
          />
        ) : (
          <CheckoutStickyActionBar
            label={checkoutSubmitLabel({
              t,
              isStripeRail: resolvedIsStripeRail,
              isCash: cashAtPickupActive || cashAtDeliveryActive,
              payTiming,
              payAfterConfirm: isCookedFoodMoMoPayAfter,
              depositLabel:
                depositAmount != null && depositAmount > 0
                  ? t('deposit.payDepositCta', 'Pay deposit · {{amount}}', {
                      amount: formatMoney(depositAmount, currency),
                    })
                  : null,
            })}
            total={stickyBreakdown.find((line) => line.tone === 'emphasize')?.value}
            totalLabel={stickyTotalLabel}
            onPress={() => { if (!submitting) void onSubmit(); }}
            loading={submitting}
            disabled={!canSubmit}
            disabledReason={stickyDisabledReason}
          />
        )}
      </View>
      <Snackbar visible={!!snack} onDismiss={() => setSnack(null)} duration={4000}>
        {snack}
      </Snackbar>

      {CompleteAddressPromptEl}

      <AppModal
        visible={addAddressModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => !addAddressSaving && setAddAddressModalVisible(false)}
      >
        <View style={[styles.modalOverlay, { backgroundColor: 'rgba(0,0,0,0.5)' }]}>
          <View
            style={[
              styles.modalBox,
              { backgroundColor: colors.surface, borderRadius: borderRadius.md, borderColor: colors.divider },
            ]}
          >
            <ScrollView {...keyboardAwareScrollProps} showsVerticalScrollIndicator={false}>
              <Text variant="titleLarge" style={{ marginBottom: spacing.md, color: colors.text.primary }}>
                {captureRecipientAddress
                  ? t('diaspora.addRecipientAddress', 'Add recipient address')
                  : t('client.placeOrder.addAddressModalTitle', 'Add delivery address')}
              </Text>
              <AddressCapture
                value={addAddressForm}
                onChange={setAddAddressForm}
                disabled={addAddressSaving}
                context="delivery"
                disableCountry={Boolean(fulfillmentCountryIso && fulfillmentNeedsAddress(fulfillment))}
              />
              <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md }}>
                <Button
                  mode="outlined"
                  style={{ flex: 1 }}
                  onPress={() => !addAddressSaving && setAddAddressModalVisible(false)}
                  disabled={addAddressSaving}
                >
                  {t('common.cancel', 'Cancel')}
                </Button>
                <Button
                  mode="contained"
                  style={{ flex: 1 }}
                  onPress={() => void submitAddAddress()}
                  loading={addAddressSaving}
                  disabled={addAddressSaving}
                >
                  {t('common.save', 'Save')}
                </Button>
              </View>
            </ScrollView>
          </View>
        </View>
      </AppModal>

      <MobilePaymentPhoneChooserSheet
        visible={linkedMoMo.chooserOpen}
        phones={linkedMoMo.phones}
        selectedPhoneId={linkedMoMo.selectedPhoneId}
        verificationMethod={linkedMoMo.verificationMethod}
        onDismiss={() => linkedMoMo.setChooserOpen(false)}
        onSelect={(phone) => {
            inlinePhone.clearSaved();
            void linkedMoMo.selectPhone(phone);
          }}
        onAddNew={linkedMoMo.openAddPhone}
        onVerify={linkedMoMo.openVerifyPhone}
      />
      <MobilePaymentPhoneVerifyModal
        visible={linkedMoMo.verifyOpen}
        mode={linkedMoMo.verifyMode}
        initialPhone={linkedMoMo.verifyInitial}
        setAsDefault
        allowSkipVerification
        onDismiss={() => linkedMoMo.setVerifyOpen(false)}
        onCompleted={(phone) => void linkedMoMo.onVerifyCompleted(phone)}
      />

      <ActionLoadingDialog visible={submitting} action="checkout_pay" />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  block: { padding: 16, borderWidth: 1, marginBottom: 12 },
  paymentMethodBlock: { paddingVertical: 10 },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },
  modalBox: {
    maxHeight: '88%',
    padding: 20,
    borderWidth: 1,
  },
});
