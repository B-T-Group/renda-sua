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
import { observer } from 'mobx-react-lite';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  ActivityIndicator,
  Button,
  Snackbar,
  Text,
  TextInput,
} from 'react-native-paper';
import { useTheme } from '../../contexts/ThemeContext';
import { useStore } from '../../stores/RootStore';
import { checkoutPrefillFromHint } from '../../utils/checkoutModeHint';
import { preflightGroupsAllowEatIn } from '../../utils/eatInEligibility';
import type { ClientRootStackParamList } from '../../navigation/types';
import type { ClientDeliveryWindowPayload } from '../../types/deliveryWindow';
import { agentApi } from '../../services/agentApi';
import { checkoutAnalytics } from '../../services/checkoutAnalytics';
import { useClientAddresses } from '../../hooks/useClientAddresses';
import { useClientProfileForPlaceOrder } from '../../hooks/useClientProfileForPlaceOrder';
import { useCheckoutOrchestrator } from '../../hooks/useCheckoutOrchestrator';
import { usePlaceOrderDiscountCode } from '../../hooks/usePlaceOrderDiscountCode';
import { useCartDeliveryFees } from '../../hooks/useCartDeliveryFees';
import { useIsStripeRail } from '../../hooks/useIsStripeRail';
import { useResolvedCheckout } from '../../hooks/useResolvedCheckout';
import { useCheckoutLinkedMoMoPhone } from '../../hooks/useCheckoutLinkedMoMoPhone';
import { useAutoLinkProfileMoMoPhone } from '../../hooks/useAutoLinkProfileMoMoPhone';
import { PayAfterConfirmExplainer } from '../../components/client/PayAfterConfirmExplainer';
import { PlaceOrderDeliveryWindowBlock } from '../../components/browse/PlaceOrderDeliveryWindowBlock';
import { PlaceOrderPaymentBlock } from '../../components/browse/PlaceOrderPaymentBlock';
import {
  MobileCheckoutInlinePhone,
  useContinueAfterPhoneSave,
  useMobileInlineCheckoutPhone,
} from '../../components/browse/MobileCheckoutInlinePhone';
import { appliedPurchaseCredit } from '../../utils/purchaseCredits';
import { MobilePaymentPhoneChooserSheet } from '../../components/dialogs/MobilePaymentPhoneChooserSheet';
import { MobilePaymentPhoneVerifyModal } from '../../components/dialogs/MobilePaymentPhoneVerifyModal';
import { ActionLoadingDialog } from '../../components/feedback/ActionLoadingDialog';
import { PlaceOrderAddressStep } from '../../components/place-order/PlaceOrderAddressStep';
import { PlaceOrderDeliveryAddressBlock } from '../../components/place-order/PlaceOrderDeliveryAddressBlock';
import { useCurrentLocationDeliveryAddress } from '../../hooks/useCurrentLocationDeliveryAddress';
import {
  offeredFulfillmentCount,
  PlaceOrderFulfillmentChoice,
  type OrderFulfillment,
} from '../../components/place-order/PlaceOrderFulfillmentChoice';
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
import { PlaceOrderFulfillmentCards } from '../../components/place-order/PlaceOrderFulfillmentCards';
import { buildFulfillmentCards, combineCartDeliveryFees } from '../../utils/buildFulfillmentCards';
import { GuidedCheckoutCard } from '../../components/checkout/GuidedCheckoutCard';
import { PaymentMethodLockedRow } from '../../components/checkout/PaymentMethodLockedRow';
import { ReservationDepositExplainer } from '../../components/checkout/ReservationDepositExplainer';
import { formatCatalogMoney } from '../../utils/catalogInventoryDisplay';
import { cartLineUnitPrice, checkoutItemsSubtotal } from '../../utils/pickupPrices';
import { resolveDepositAmount, isMoMoDepositCheckoutPath, preflightDepositCopy } from '../../types/deposit';
import { checkoutPreflightBlocker } from '../../utils/checkoutPreflightBlocker';
import {
  checkoutEtaLine,
  checkoutWindowSectionVisible,
  checkoutWindowStickyText,
} from '../../utils/checkoutWindowSummary';
import {
  checkoutReceiveDisabledReason,
  checkoutReviewDisabledReason,
  isCheckoutBackNavigation,
  type CheckoutFlowStep,
} from '../../utils/checkoutReceiveStep';
import { isAddressComplete } from '../../utils/addressCompleteness';
import {
  cartShippingAvailability,
  fulfillmentNeedsAddress,
  fulfillmentNeedsWindow,
} from '../../utils/fulfillmentMethod';
import { useCompleteAddressPrompt } from '../../hooks/useCompleteAddressPrompt';
import { toOrderItemVariantId } from '../../utils/shopperVariantSelection';
import type { CartLine } from '../../types/cart';
import { ItemAfterTaxNote } from '../../components/client/ItemAfterTaxNote';
import { afterTaxParts, findTaxPreviewLine } from '../../utils/checkoutTaxPreview';
import type { RecipientContact } from '../../types/clientOrder';
import type { SavedRecipient } from '../../types/recipient';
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
import { shouldShowDeliveryFeeRow } from '../../utils/deliveryFeeRow';

type PayTiming = 'pay_now' | 'pay_at_delivery' | 'pay_at_pickup';
type Fulfillment = OrderFulfillment;

const BLANK_ADDRESS_FORM: DeliveryAddressFormValue = {
  address_line_1: '',
  address_line_2: '',
  city: '',
  state: '',
  postal_code: '',
  country: '',
};

function deliverySumFromMap(byBusiness: Map<string, import('../../types/placeOrderPricing').ItemDeliveryFeeResponse | null>): number {
  let s = 0;
  byBusiness.forEach((v) => {
    if (v) s += Number(v.deliveryFee) || 0;
  });
  return s;
}

export default observer(function CartCheckoutScreen() {
  const { t, i18n } = useTranslation();
  const { colors, typography, borderRadius, spacing } = useTheme();
  const keyboardVerticalOffset = useKeyboardVerticalOffset();
  const navigation = useNavigation<NativeStackNavigationProp<ClientRootStackParamList>>();
  const route = useRoute<RouteProp<ClientRootStackParamList, 'CartCheckout'>>();
  const reorderPrefill = route.params;
  const { cart } = useStore();
  const { addresses, loading: addrLoading, error: addrError, refetch: refetchAddresses } = useClientAddresses();
  const { user: meUser, loading: profileLoading } = useClientProfileForPlaceOrder();
  const { isStripeRail, loading: stripeRailLoading } = useIsStripeRail();
  const { placeCartOrders, submitting } = useCheckoutOrchestrator();
  const { openPrompt, Prompt: CompleteAddressPromptEl } = useCompleteAddressPrompt();

  const cartItemsForPreflight = useMemo(
    () =>
      cart.items.map((l) => {
        const orderVariantId = toOrderItemVariantId(l.variantId);
        return {
          business_inventory_id: l.inventoryItemId,
          quantity: l.quantity,
          ...(orderVariantId ? { item_variant_id: orderVariantId } : {}),
        };
      }),
    [cart.items]
  );

  // Use the first cart item's seller country as provisional fallback while no address is selected.
  const provisionalCountry = cart.items[0]?.sellerCountry?.trim().toUpperCase();

  const [addressId, setAddressId] = useState(reorderPrefill?.deliveryAddressId ?? '');
  // Restaurant page choice, unless reorder passed its own method.
  const modeHint = checkoutPrefillFromHint(
    cart.checkoutModeHint,
    cart.items,
    reorderPrefill?.fulfillmentMethod
  );
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<CheckoutPaymentMethod>('online');
  const [fulfillment, setFulfillment] = useState<Fulfillment>(
    (reorderPrefill?.fulfillmentMethod as Fulfillment) || modeHint?.fulfillment || 'pickup'
  );
  const [eatIn, setEatIn] = useState(modeHint?.eatIn ?? false);
  // Pickup is the default when available; confirmed immediately.
  const [hasChosenFulfillment, setHasChosenFulfillment] = useState(true);
  const [couponExpanded, setCouponExpanded] = useState(false);
  // Online checkout pays now; pay on delivery is selected as its own payment method.
  const [payTiming, setPayTiming] = useState<PayTiming>('pay_now');
  const [instructions, setInstructions] = useState('');
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [snack, setSnack] = useState<string | null>(null);
  const [checkoutStep, setCheckoutStep] = useState<CheckoutFlowStep>('receive');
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

  const fulfillmentCountryIso = (provisionalCountry ?? '').trim().toUpperCase();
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

  const preflightRequest = useMemo(() => {
    if (cartItemsForPreflight.length === 0) return null;
    const address =
      preflightAddressId && fulfillmentNeedsAddress(fulfillment)
        ? { delivery_address_id: preflightAddressId }
        : {};
    if (fulfillmentNeedsAddress(fulfillment) && preflightAddressId) {
      return {
        items: cartItemsForPreflight,
        fulfillment_method: fulfillment,
        ...address,
      };
    }
    if (provisionalCountry || address.delivery_address_id) {
      return {
        items: cartItemsForPreflight,
        fulfillment_method: fulfillment,
        ...(fulfillment === 'pickup' ? { payment_method: selectedPaymentMethod } : {}),
        ...(provisionalCountry ? { provisional_country: provisionalCountry } : {}),
        ...address,
      };
    }
    return null;
  }, [cartItemsForPreflight, preflightAddressId, fulfillment, provisionalCountry, selectedPaymentMethod]);
  const {
    config: preflightConfig,
    loading: preflightLoading,
    refetch: refetchPreflight,
    resolvedKey: preflightResolvedKey,
  } = useResolvedCheckout({
    request: preflightRequest,
    enabled: cartItemsForPreflight.length > 0,
  });

  const checkoutBlocker = useMemo(
    () => checkoutPreflightBlocker(preflightConfig, preflightLoading),
    [preflightConfig, preflightLoading]
  );

  // Payment rail resolution: prefer preflight config over legacy buyer-rail hook.
  // Preflight is server-authoritative and considers payer country, seller country,
  // diaspora status, and payment account setup.
  const resolvedIsStripeRail = preflightConfig
    ? preflightConfig.checkout_method === 'STRIPE'
    : isStripeRail;

  // Store pickup is offered only when every seller group supports it.
  // Canada: item lines show their price after tax, so the sticky total says it is before tax.
  const hasAfterTaxLines = (preflightConfig?.groups ?? []).some(
    (g) => (g.tax_preview?.items?.length ?? 0) > 0
  );
  const stickyTotalLabel = hasAfterTaxLines
    ? t('checkout.totalBeforeTax', 'Total (before tax)')
    : undefined;

  const pickupEligible = useMemo(() => {
    const groups = preflightConfig?.groups ?? [];
    return groups.length > 0 && groups.every((g) => g.pickup_eligible === true);
  }, [preflightConfig]);
  // Eat in / take out: every group is pickup-eligible and all lines are from a
  // restaurant location (server eat_in_eligible).
  const eatInAvailable =
    pickupEligible && preflightGroupsAllowEatIn(preflightConfig?.groups);

  const { eligible: shippingEligible, partial: shippingPartial } = useMemo(
    () => cartShippingAvailability(preflightConfig?.groups ?? []),
    [preflightConfig]
  );

  const fulfillmentConfirmed =
    !(pickupEligible || shippingEligible) || hasChosenFulfillment;

  // Diaspora orders require Stripe pay-now only; someone else always receives.
  const diasporaContext = preflightConfig?.diaspora;
  const isDiaspora = requiresStripePayNow(diasporaContext);
  const cashOnlyMarket = preflightConfig?.cash_only_market === true;
  const cashAtPickupEligible = preflightConfig?.cash_at_pickup_eligible === true;
  const hasActiveOnlineRail = preflightConfig?.has_active_online_rail !== false;
  const cashAtPickupActive =
    fulfillment === 'pickup' &&
    !isDiaspora &&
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
    !isDiaspora &&
    !resolvedIsStripeRail &&
    cashAtDeliveryEligible &&
    (selectedPaymentMethod === 'cash_at_delivery' || payOnDeliveryOnly);
  useEffect(() => {
    if (cashOnlyMarket && fulfillment === 'pickup' && selectedPaymentMethod !== 'cash_at_pickup') {
      setSelectedPaymentMethod('cash_at_pickup');
    }
  }, [cashOnlyMarket, fulfillment, selectedPaymentMethod]);
  const needsLinkedMoMoPhone =
    fulfillmentConfirmed && !isDiaspora && !resolvedIsStripeRail && !cashAtPickupActive && !cashAtDeliveryActive;
  const linkedMoMo = useCheckoutLinkedMoMoPhone(needsLinkedMoMoPhone);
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
      checkoutAnalytics.deliveryUnavailableShown({ checkout_mode: 'cart' });
    }
  }, [deliveryKnownUnavailable]);

  const switchToPickupFromUnavailable = useCallback(() => {
    checkoutAnalytics.switchedToPickup({ checkout_mode: 'cart' });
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

  useEffect(() => {
    if (preflightLoading || !preflightConfig) return;
    if (fulfillment !== 'pickup' || pickupEligible) return;
    if (shippingEligible) setFulfillment('shipping');
    else setFulfillment('delivery');
  }, [fulfillment, pickupEligible, preflightConfig, preflightLoading, shippingEligible]);

  const unavailableBusinessIds = useMemo(
    () =>
      new Set(
        (preflightConfig?.groups ?? [])
          .filter(
            (g) =>
              !deliveryCoverage.scheduledOnly && g.delivery_availability?.available === false
          )
          .map((g) => g.business_id)
      ),
    [preflightConfig, deliveryCoverage.scheduledOnly]
  );

  // Pickup timing follows the rail: card orders authorize now, MoMo pays at pickup.
  // Diaspora orders always use Stripe pay-now.
  const isCookedFoodMoMoPayAfter =
    preflightConfig?.pay_after_merchant_confirm_eligible === true;

  useEffect(() => {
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

  useEffect(() => {
    setDeliveryScheduleOk(true);
    setDeliveryWindow(null);
    setDeliveryWindowLabel(null);
  }, [fulfillment]);

  // Clear recipient when fulfillment country changes (not on initial mount)
  const prevProvisionalCountryRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (
      someoneElseReceiving &&
      provisionalCountry &&
      prevProvisionalCountryRef.current !== undefined &&
      prevProvisionalCountryRef.current !== provisionalCountry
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
    prevProvisionalCountryRef.current = provisionalCountry;
  }, [provisionalCountry, someoneElseReceiving]);

  const onDwReadyChange = useCallback((ok: boolean) => {
    setDeliveryScheduleOk(ok);
  }, []);

  const onDwCommit = useCallback((w: ClientDeliveryWindowPayload | null) => {
    setDeliveryWindow(w);
  }, []);

  const onWindowLabel = useCallback((label: string | null) => {
    setDeliveryWindowLabel(label);
  }, []);

  const businessGroups = useMemo(() => [...cart.groupedByBusiness.values()] as CartLine[][], [cart.groupedByBusiness, cart.items]);

  const pickupLocations = useMemo(
    () =>
      businessGroups.map((lines) => ({
        name: lines[0].businessName,
      })),
    [businessGroups]
  );

  const feeRows = useMemo(
    () =>
      [...cart.groupedByBusiness.entries()].map(([businessId, lines]) => ({
        businessId,
        sampleInventoryItemId: lines[0].inventoryItemId,
        subtotal: lines.reduce(
          (sum, line) => sum + line.itemData.price * line.quantity,
          0
        ),
      })),
    [cart.groupedByBusiness, cart.items]
  );

  const discountCode = usePlaceOrderDiscountCode();
  const singleBusiness = cart.groupedByBusiness.size === 1;
  const currency = cart.items[0]?.itemData.currency ?? 'XAF';

  const {
    byBusiness: feeByBiz,
    loading: feeLoading,
    error: feeError,
    resolvedKey: feeResolvedKey,
    requestKey: feeRequestKey,
  } = useCartDeliveryFees({
    rows: feeRows,
    addressId: deliveryAddressId,
    enabled: Boolean(
      fulfillmentConfirmed &&
        fulfillment === 'delivery' &&
        deliveryAddressId &&
        !addrLoading &&
        cart.items.length > 0
    ),
    requiresFastDelivery: false,
  });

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
        await refetchAddresses();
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

  // Order-type commissions: pickup / eat-in pays a lower commission, so the items are
  // repriced at the pickup price (the preflight's group subtotals once loaded, which is what
  // the order will charge). Delivery and shipping keep the cart (delivery) price.
  const itemsFulfillment = fulfillmentConfirmed ? fulfillment : 'delivery';
  const subtotal = useMemo(
    () =>
      checkoutItemsSubtotal({
        lines: cart.items,
        fulfillment: itemsFulfillment,
        preflightGroupSubtotals:
          !preflightLoading && preflightConfig
            ? preflightConfig.groups.map((group) => group.subtotal)
            : null,
      }),
    [cart.items, itemsFulfillment, preflightConfig, preflightLoading]
  );
  const pickupSavings =
    itemsFulfillment === 'pickup' ? Math.max(0, cart.subtotal - subtotal) : 0;
  const deliveryAmount = useMemo(() => {
    if (!fulfillmentConfirmed || fulfillment === 'pickup') return 0;
    if (fulfillment === 'shipping') {
      return (preflightConfig?.groups ?? []).reduce(
        (sum, group) => sum + (Number(group.delivery_fee) || 0),
        0
      );
    }
    return deliverySumFromMap(feeByBiz);
  }, [feeByBiz, fulfillment, fulfillmentConfirmed, preflightConfig]);
  const discountAmount = useMemo(() => {
    if (!singleBusiness || !discountCode.appliedCode || discountCode.percentage <= 0) return 0;
    const base = subtotal + deliveryAmount;
    return Number(((base * discountCode.percentage) / 100).toFixed(2));
  }, [deliveryAmount, discountCode.appliedCode, discountCode.percentage, singleBusiness, subtotal]);
  const grandTotal = Math.max(0, subtotal + deliveryAmount - discountAmount);
  const serviceFee = (preflightConfig?.groups ?? []).reduce(
    (sum, group) => sum + (Number(group.service_fee) || 0),
    0
  );

  // Deposit UI only when the server quotes a deposit. Cooked-food carts never
  // take a reservation deposit.
  const isCookedFoodCart = useMemo(
    () =>
      cart.items.length > 0 &&
      cart.items.every((l) => l.itemData.isCookedFood === true),
    [cart.items]
  );
  const momoPayNowDeliveryEnabled = preflightConfig?.momo_pay_now_delivery_enabled ?? false;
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
      cookedFoodOrder: isCookedFoodCart || isCookedFoodMoMoPayAfter,
    });
  }, [
    isDiaspora,
    resolvedIsStripeRail,
    preflightConfig,
    payTiming,
    momoPayNowDeliveryEnabled,
    isCookedFoodCart,
    isCookedFoodMoMoPayAfter,
  ]);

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

  const cartDeliveryWaived = useMemo(() => {
    if (fulfillment !== 'delivery' || feeByBiz.size === 0) return false;
    let sawFee = false;
    let allWaived = true;
    feeByBiz.forEach((fee) => {
      if (!fee) return;
      sawFee = true;
      if (fee.deliveryFeeWaived !== true) allWaived = false;
    });
    return sawFee && allWaived;
  }, [feeByBiz, fulfillment]);

  const cartDeliveryBeforeWaiver = useMemo(() => {
    let total = 0;
    feeByBiz.forEach((fee) => {
      if (fee?.deliveryFeeWaived) {
        total += Number(fee.deliveryFeeBeforeWaiver) || 0;
      }
    });
    return total;
  }, [feeByBiz]);

  const stickyBreakdown = useMemo((): CheckoutStickyBreakdownLine[] => {
    const lines: CheckoutStickyBreakdownLine[] = [
      {
        label: t('cart.subtotal', 'Subtotal'),
        value: formatCatalogMoney(subtotal, currency),
        ...(pickupSavings > 0
          ? {
              hint: t('checkout.pickupSavings', 'You save {{amount}} with pickup', {
                amount: formatCatalogMoney(pickupSavings, currency),
              }),
            }
          : {}),
      },
    ];

    if (!fulfillmentConfirmed) {
      lines.push({
        label: t('checkout.deliveryFee', 'Delivery'),
        value: t('client.placeOrder.summary.chooseFulfillment', 'Choose delivery or pickup'),
        tone: 'secondary',
      });
    } else if (fulfillment === 'pickup') {
      // Pickup has no delivery fee; don't show a "Waived" line.
    } else if (fulfillment === 'shipping') {
      if (shouldShowDeliveryFeeRow(deliveryAmount)) lines.push({
        label: t('client.placeOrder.summary.shippingFee', 'Shipping fee'),
        value: formatCatalogMoney(deliveryAmount, currency),
      });
    } else if (feeLoading) {
      lines.push({
        label: t('checkout.deliveryFee', 'Delivery'),
        value: '…',
        tone: 'secondary',
      });
    } else if (!deliveryAddressId) {
      lines.push({
        label: t('checkout.deliveryFee', 'Delivery'),
        value: t('client.placeOrder.summary.deliveryFeePending', 'Add address'),
        tone: 'secondary',
      });
    } else if (cartDeliveryWaived) {
      lines.push({
        label: t('checkout.deliveryFee', 'Delivery'),
        value: t('client.placeOrder.summary.deliveryFeeWaived', 'Waived'),
        strike:
          cartDeliveryBeforeWaiver > 0
            ? formatCatalogMoney(cartDeliveryBeforeWaiver, currency)
            : undefined,
        tone: 'success',
      });
    } else if (shouldShowDeliveryFeeRow(deliveryAmount)) {
      // Delivery is 0 (eat-in, free delivery): leave the row out.
      lines.push({
        label: t('checkout.deliveryFee', 'Delivery'),
        value: formatCatalogMoney(deliveryAmount, currency),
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
        label: t('checkout.discount', 'Discount'),
        value: `−${formatCatalogMoney(discountAmount, currency)}`,
        tone: 'success',
      });
    }

    const credit = appliedPurchaseCredit({
      itemSubtotal: subtotal,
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
            : t('cart.total', 'Order total'),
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
    pickupSavings,
    cartDeliveryBeforeWaiver,
    cartDeliveryWaived,
    currency,
    deliveryAddressId,
    deliveryAmount,
    depositAmount,
    discountAmount,
    feeLoading,
    fulfillment,
    fulfillmentConfirmed,
    grandTotal,
    preflightConfig?.purchase_credits?.total,
    cashAtPickupActive,
    cashAtDeliveryActive,
    serviceFee,
    preflightConfig?.tax_notice,
    subtotal,
    t,
  ]);

  const fulfillmentOptions = offeredFulfillmentCount({
    pickupAvailable: pickupEligible,
    deliveryHidden: !deliveryOffered,
    shippingAvailable: shippingEligible,
    shippingDisabled: shippingPartial,
  });
  const fulfillmentChoice = (
    <PlaceOrderFulfillmentChoice
      value={fulfillment}
      onChange={chooseFulfillment}
      deliveryHidden={!deliveryOffered}
      deliveryDisabledReason={t(
        'client.placeOrder.deliveryUnavailable',
        'Delivery is currently unavailable.'
      )}
      pickupAvailable={pickupEligible}
      eatInAvailable={
        pickupEligible && preflightGroupsAllowEatIn(preflightConfig?.groups)
      }
      eatIn={eatIn}
      onEatInChange={setEatIn}
      shippingAvailable={shippingEligible}
      shippingDisabled={shippingPartial}
      pickupLocations={pickupLocations}
      deliveryPriceLabel={
        !!deliveryAddressId && !feeLoading
          ? formatCatalogMoney(deliveryAmount, currency)
          : undefined
      }
      deliveryPriceLoading={fulfillment === 'delivery' && feeLoading}
      deliveryPriceHint={
        !deliveryAddressId
          ? t(
              'client.placeOrder.deliveryPriceAddressRequired',
              'Choose an address to see the delivery price.'
            )
          : undefined
      }
    />
  );
  const fulfillmentCards = buildFulfillmentCards({
    fulfillment,
    fulfillmentConfirmed,
    chooseFulfillment,
    preflightRequest,
    preflightLoading,
    addressCheckPending,
    preflightResolvedKey,
    preflightConfig,
    pickupCardAddress: pickupLocations.map((loc) => loc.name).filter(Boolean).join(', '),
    pickupEnabled: pickupEligible,
    eatInAvailable,
    eatIn,
    setEatIn,
    shippingEnabled: shippingEligible,
    shippingDisabled: shippingPartial,
    deliveryFeeState: {
      loading:
        feeLoading ||
        (fulfillment === 'delivery' &&
          Boolean(deliveryAddressId) &&
          feeResolvedKey !== feeRequestKey),
      error: feeError,
      data: combineCartDeliveryFees(feeRows.length, feeByBiz),
    },
    isDiaspora,
    lineSubtotal: subtotal,
    food: isCookedFoodCart,
    deliveryOffered,
    deliveryAddressId,
    selectedAddress,
    hasSavedAddress: dropOffAddressesForFulfillment(addresses, fulfillmentCountryIso, true).length > 0,
    currency,
    formatCatalogMoney,
    resolvedIsStripeRail,
    deliveryCheckStatus,
    deliveryWindowLabel,
    scheduledOnly: deliveryCoverage.scheduledOnly,
    language: i18n.language,
    t,
  });

  const scrollFulfillment =
    fulfillmentOptions === 0
      ? null
      : fulfillmentOptions === 1
        ? fulfillmentChoice
        : <PlaceOrderFulfillmentCards cards={fulfillmentCards} />;

  const wizardPhase = useMemo((): 'loading' | 'address' | 'checkout' => {
    if (addrLoading || profileLoading || stripeRailLoading) return 'loading';
    if (cart.items.length === 0) return 'loading';
    if (fulfillmentNeedsAddress(fulfillment) && addresses.length === 0) return 'address';
    return 'checkout';
  }, [
    addrLoading,
    profileLoading,
    stripeRailLoading,
    cart.items.length,
    addresses.length,
    fulfillment,
  ]);

  const openAddAddressModal = useCallback(() => {
    setAddAddressForm({
      ...BLANK_ADDRESS_FORM,
      country: fulfillmentNeedsAddress(fulfillment) && fulfillmentCountryIso ? fulfillmentCountryIso : '',
    });
    setAddAddressModalVisible(true);
  }, [fulfillment, fulfillmentCountryIso]);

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

  /**
   * Payment rail resolution (server-authoritative):
   * - resolvedIsStripeRail comes from preflightConfig.checkout_method === 'STRIPE'
   * - Preflight considers: payer country, seller country, diaspora status, payment setup
   * - Local CM→CM = MoMo | Diaspora CA/US→CM = Stripe | CA seller = Stripe
   * - DO NOT determine rail from buyer country alone; trust preflight response
   */

  const ageConfirmationMissing = Boolean(preflightConfig?.requires_age_confirmation) && !ageConfirmed;
  const canSubmit = useMemo(() => {
    if (submitting) return false;
    if (ageConfirmationMissing) return false;
    if (!fulfillmentConfirmed) return false;
    if (checkoutBlocker) return false;
    if (preflightLoading) return false;
    
    if (isRecipientDraftIncomplete(someoneElseReceiving, recipient)) return false;
    
    if (fulfillment === 'pickup') {
      // Pickup must be backed by a successful preflight that confirms every
      // seller group supports it — never submit unvalidated pickup payloads.
      return Boolean(preflightConfig) && pickupEligible && deliveryScheduleOk;
    }
    if (fulfillment === 'shipping') {
      return (
        Boolean(preflightConfig) &&
        shippingEligible &&
        !!deliveryAddressId &&
        !stripeDeliveryAddressIncomplete
      );
    }
    if (!deliveryAddressId || !deliveryScheduleOk || feeLoading) return false;
    if (stripeDeliveryAddressIncomplete) return false;
    if (deliveryAddressCheckBlocks(deliveryCheckStatus)) return false;
    if (inlinePhone.missing || inlinePhone.show) return false;
    return true;
  }, [
    ageConfirmationMissing,
    deliveryAddressId,
    checkoutBlocker,
    deliveryScheduleOk,
    deliveryCheckStatus,
    feeLoading,
    fulfillment,
    fulfillmentConfirmed,
    pickupEligible,
    preflightConfig,
    preflightLoading,
    shippingEligible,
    stripeDeliveryAddressIncomplete,
    submitting,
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
    if (submitting) return false;
    if (!fulfillmentConfirmed) return false;
    if (checkoutBlocker) return false;
    if (preflightLoading) return false;
    if (isRecipientDraftIncomplete(someoneElseReceiving, recipient)) return false;
    if (fulfillment === 'pickup') {
      return Boolean(preflightConfig) && pickupEligible && deliveryScheduleOk;
    }
    if (fulfillment === 'shipping') {
      return (
        Boolean(preflightConfig) &&
        shippingEligible &&
        !!deliveryAddressId &&
        !stripeDeliveryAddressIncomplete
      );
    }
    if (!deliveryAddressId || !deliveryScheduleOk || feeLoading) return false;
    if (stripeDeliveryAddressIncomplete) return false;
    if (deliveryAddressCheckBlocks(deliveryCheckStatus)) return false;
    return true;
  }, [
    checkoutBlocker,
    deliveryAddressId,
    deliveryCheckStatus,
    deliveryScheduleOk,
    feeLoading,
    fulfillment,
    fulfillmentConfirmed,
    pickupEligible,
    preflightConfig,
    preflightLoading,
    recipient,
    shippingEligible,
    someoneElseReceiving,
    stripeDeliveryAddressIncomplete,
    submitting,
  ]);

  const locatingDelivery =
    fulfillmentNeedsAddress(fulfillment) &&
    addressesForDelivery.length === 0 &&
    !captureRecipientAddress &&
    (currentLocation.status === 'idle' || currentLocation.status === 'resolving');
  const cartAddressMissing =
    fulfillmentNeedsAddress(fulfillment) && !deliveryAddressId && !hideShopperAddressBook;
  const stickyReasonInput = {
    recipientIncomplete: isRecipientDraftIncomplete(someoneElseReceiving, recipient),
    recipientAddressMissing: captureRecipientAddress && !deliveryAddressId,
    momoMissing: inlinePhone.missing || inlinePhone.show,
    blockerCode: checkoutBlocker?.code,
    blockerMessage:
      getCashAtPickupBlockerCopy(checkoutBlocker, t)?.body ??
      preflightBlockerText(checkoutBlocker, t),
    addressMissing: cartAddressMissing && !captureRecipientAddress && !locatingDelivery,
    windowMissing: fulfillmentNeedsWindow(fulfillment) && !deliveryScheduleOk,
    loading:
      preflightLoading ||
      (fulfillment === 'delivery' && feeLoading) ||
      currentLocation.status === 'resolving',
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
        ? preflightConfig?.groups?.[0]?.seller_country
        : selectedAddress?.country,
    state:
      fulfillment === 'pickup'
        ? preflightConfig?.groups?.[0]?.seller_state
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
      if (eatInAvailable && eatIn) return t('orders.eatIn.eatIn', 'Eat in');
      if (eatInAvailable) return t('orders.eatIn.takeOut', 'Take out');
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
    selectedAddress,
    t,
    windowSectionVisible,
    windowStickyText,
  ]);

  const onSubmit = useCallback(async () => {
    if (submitting || !canSubmit) return;
    setSnack(null);
    const isPickup = fulfillment === 'pickup';
    const recipientPayload = buildRecipientPayload(someoneElseReceiving, recipient);
    
    const common = {
      fulfillment_method: fulfillment,
      ...(isPickup && eatIn && eatInAvailable ? { eat_in: true } : {}),
      ...(isPickup ? {} : { delivery_address_id: deliveryAddressId }),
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
      ...(singleBusiness && discountCode.appliedCode ? { discount_code: discountCode.appliedCode } : {}),
      ...(recipientPayload ? { recipient: recipientPayload } : {}),
    };

    const payloads = businessGroups.map((group) => ({
      ...common,
      items: group.map((line) => {
        const orderVariantId = toOrderItemVariantId(line.variantId);
        return {
          business_inventory_id: line.inventoryItemId,
          quantity: line.quantity,
          ...(orderVariantId ? { item_variant_id: orderVariantId } : {}),
        };
      }),
    }));

    const outcome = await placeCartOrders({ payloads, resolvedConfig: preflightConfig });
    if (outcome.type === 'busy') return;
    if (outcome.type === 'cancelled') {
      setSnack(t('client.placeOrder.payment.paymentCancelled', 'Payment cancelled. Your order is awaiting payment.'));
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
            t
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
        checkout_mode: 'cart',
        order_count: outcome.orderNumbers.length,
      });
    }

    // Keep cart until MoMo succeeds so deposit-fail can return to checkout with items.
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
              isDepositOrder: outcome.isDepositOrder === true ? true : undefined,
              depositAmount: depositAmount || undefined,
              amountDue: amountDueAfterDeposit ?? undefined,
              currency,
              checkoutReturn: { to: 'cart-checkout' },
            },
          },
        ],
      });
      return;
    }

    cart.clear();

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
            orderNumbers: outcome.orderNumbers,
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
    businessGroups,
    canSubmit,
    cart,
    submitting,
    deliveryWindow,
    discountCode.appliedCode,
    fulfillment,
    eatIn,
    eatInAvailable,
    instructions,
    resolvedIsStripeRail,
    meUser?.phone_number,
    navigation,
    payTiming,
    cashAtDeliveryActive,
    cashAtPickupActive,
    placeCartOrders,
    preflightConfig,
    singleBusiness,
    t,
    linkedMoMo.selectedPhoneId,
    inlinePhone.missing,
    inlinePhone.show,
    inlinePhone.phonePayload,
    inlinePhone.requirePhone,
    linkedMoMo.linkedPhone?.phone_e164,
    inlinePhone.saved?.e164,
    depositAmount,
    amountDueAfterDeposit,
  ]);

  useContinueAfterPhoneSave(
    inlinePhone.pending,
    inlinePhone.setPending,
    canSubmit,
    submitting,
    onSubmit
  );

  useEffect(() => {
    if (cart.items.length === 0) navigation.goBack();
  }, [cart.items.length, navigation]);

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
        contentContainerStyle={{ padding: spacing.md, paddingBottom: spacing.md }}
      >
        <CheckoutProgressStepper
          steps={[
            { key: 'cart', label: t('checkout.progress.cart', 'Cart') },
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
            message={preflightBlockerText(checkoutBlocker, t) ?? ''}
            style={{ marginVertical: spacing.sm }}
          />
        ) : null}

        {checkoutStep === 'receive' ? (
          <>
            <Text variant="titleMedium" style={{ marginBottom: spacing.md }}>
              {t('checkout.title', 'Checkout')}
            </Text>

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
                  country={provisionalCountry}
                  defaultCountryCode={
                    provisionalCountry && (provisionalCountry === 'CM' || provisionalCountry === 'GA')
                      ? (provisionalCountry as CountryCode)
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
            ) : null}

            {businessGroups.map((lines) => (
              <View
                key={lines[0].businessId}
                style={[styles.block, { borderColor: colors.divider, backgroundColor: colors.surface, borderRadius: borderRadius.md }]}
              >
                <Text variant="titleSmall" style={{ marginBottom: spacing.sm }}>
                  {lines[0].businessName ?? t('checkout.businessOrder', 'Order from seller')}
                </Text>
                {fulfillmentConfirmed &&
                fulfillment === 'delivery' &&
                unavailableBusinessIds.has(lines[0].businessId) ? (
                  <Text
                    variant="bodySmall"
                    style={{ color: colors.warning.main, marginBottom: spacing.xs }}
                  >
                    {t(
                      'checkout.groupDeliveryUnavailable',
                      'This seller cannot deliver right now.'
                    )}
                  </Text>
                ) : null}
                {lines.map((l, lineIndex) => (
                  <View
                    key={`${l.inventoryItemId}::${l.variantId ?? ''}`}
                    style={{ marginBottom: spacing.xs }}
                  >
                    <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
                      {l.itemData.name}
                      {l.variantName ? ` (${l.variantName})` : ''} × {l.quantity} —{' '}
                      {formatCatalogMoney(
                        cartLineUnitPrice(l, itemsFulfillment) * l.quantity,
                        l.itemData.currency
                      )}
                    </Text>
                    <ItemAfterTaxNote
                      currency={l.itemData.currency}
                      parts={afterTaxParts(
                        findTaxPreviewLine(
                          preflightConfig?.groups.find((g) => g.business_id === l.businessId),
                          {
                            inventoryItemId: l.inventoryItemId,
                            variantId: l.variantId,
                            quantity: l.quantity,
                            unitPrice: cartLineUnitPrice(l, itemsFulfillment),
                          },
                          lineIndex,
                          lines.length
                        )
                      )}
                    />
                  </View>
                ))}
              </View>
            ))}

            {scrollFulfillment ? (
              <View style={{ marginBottom: spacing.sm }}>{scrollFulfillment}</View>
            ) : null}


            {windowSectionVisible && fulfillment === 'pickup' ? (
              <GuidedCheckoutCard
                title={t(
                  'client.placeOrder.deliveryWindow.pickupTitle',
                  'When will you pick up your order?'
                )}
              >
                <PlaceOrderDeliveryWindowBlock
                  countryCode={preflightConfig?.groups?.[0]?.seller_country?.trim() ?? ''}
                  stateCode={preflightConfig?.groups?.[0]?.seller_state?.trim() ?? ''}
                  enabled={Boolean(
                    preflightConfig?.groups?.[0]?.seller_country?.trim() &&
                      preflightConfig?.groups?.[0]?.seller_state?.trim()
                  )}
                  fulfillment="pickup"
                  businessLocationId={preflightConfig?.groups?.[0]?.business_location_id}
                  scheduleRequired={!!preflightConfig?.schedule_required}
                  allowSchedule={preflightConfig?.schedule_allowed !== false}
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
                pickupAvailable={pickupEligible}
                onChangeAddress={scrollToDeliveryAddress}
                onSwitchToPickup={switchToPickupFromUnavailable}
              />
            ) : null}


            {fulfillmentConfirmed &&
            fulfillmentNeedsAddress(fulfillment) &&
            stripeDeliveryAddressIncomplete &&
            !sendingOrderHome ? (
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
                  businessLocationId={preflightConfig?.groups?.[0]?.business_location_id}
                  scheduleRequired={!!preflightConfig?.schedule_required}
                  allowSchedule={preflightConfig?.schedule_allowed !== false}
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
                currency={preflightConfig?.groups?.[0]?.currency}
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
            !(preflightConfig?.schedule_allowed === false && !resolvedIsStripeRail) ? (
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

            {fulfillmentConfirmed && isCookedFoodMoMoPayAfter ? (
              <View style={{ marginBottom: spacing.sm }}>
                <PayAfterConfirmExplainer />
              </View>
            ) : null}


            {fulfillmentConfirmed && isDiaspora && diasporaContext?.payer_charge_estimate ? (
              <View style={[styles.block, { borderColor: colors.divider, backgroundColor: colors.surface, borderRadius: borderRadius.md }]}>
                <PayerChargeSummary diaspora={diasporaContext} locale={t('common.locale', 'en')} />
              </View>
            ) : null}

            {singleBusiness ? (
              couponExpanded || discountCode.appliedCode ? (
                <View style={[styles.block, { borderColor: colors.divider, backgroundColor: colors.surface, borderRadius: borderRadius.md }]}>
                  <Text variant="titleSmall">{t('client.placeOrder.discountCode.label', 'Discount code')}</Text>
                  <TextInput mode="outlined" value={discountCode.draft} onChangeText={discountCode.setDraft} style={{ marginTop: spacing.sm }} />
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
                <View style={{ alignItems: 'flex-start' }}>
                  <Button
                    mode="text"
                    compact
                    icon="ticket-percent-outline"
                    onPress={() => setCouponExpanded(true)}
                  >
                    {t('client.placeOrder.discountCode.haveCoupon', 'Have a coupon?')}
                  </Button>
                </View>
              )
            ) : null}

            {!cashAtDeliveryActive &&
            depositAmount != null &&
            depositAmount > 0 &&
            !isCookedFoodCart &&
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
                    countryIsos={cart.items.map((line) => line.sellerCountry)}
                  />
                </View>

                {inlinePhone.show ? (
                  <MobileCheckoutInlinePhone
                    defaultCountry={provisionalCountry}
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
              numberOfLines={3}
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
                  preflightBlockerText(checkoutBlocker, t) ??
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

      <Snackbar visible={!!snack} onDismiss={() => setSnack(null)} duration={5000}>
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
          <View style={[styles.modalBox, { backgroundColor: colors.surface, borderRadius: borderRadius.md, borderColor: colors.divider }]}>
            <ScrollView {...keyboardAwareScrollProps} showsVerticalScrollIndicator={false}>
              <Text variant="titleLarge" style={{ marginBottom: spacing.md }}>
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
                <Button mode="outlined" style={{ flex: 1 }} onPress={() => !addAddressSaving && setAddAddressModalVisible(false)} disabled={addAddressSaving}>
                  {t('common.cancel', 'Cancel')}
                </Button>
                <Button mode="contained" style={{ flex: 1 }} onPress={() => void submitAddAddress()} loading={addAddressSaving} disabled={addAddressSaving}>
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
});

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  block: { padding: 16, borderWidth: 1, marginBottom: 12 },
  paymentMethodBlock: { paddingVertical: 10 },
  modalOverlay: { flex: 1, justifyContent: 'center', padding: 24 },
  modalBox: { maxHeight: '88%', padding: 20, borderWidth: 1 },
});
