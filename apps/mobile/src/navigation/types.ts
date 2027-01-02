import type { NavigatorScreenParams } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { PersonaSlug } from '../types/persona';
import type { AssistantContext } from '../utils/assistantChips';
import type { SlotKey } from '../types/dedicatedAgents';

export type EnrollPersonaParams = { targetPersona: PersonaSlug };

export type EnrollStackParamList = {
  EnrollPersonaExplain: EnrollPersonaParams;
  EnrollPersonaSetup: EnrollPersonaParams;
  EnrollPersonaRoleIntro: EnrollPersonaParams;
  EnrollPersonaSuccess: EnrollPersonaParams;
};

export type SignupParams = {
  /** Preselect a persona from FTUE / hero / nudge CTAs. */
  preselectedPersona?: 'client' | 'agent' | 'business';
  /** With the business persona: start with "renting out items" as the main interest. */
  preselectedMainInterest?: 'sell_items' | 'rent_items';
  /** With the business persona: first location should be created as a restaurant. */
  preselectedRestaurant?: boolean;
  /** Attribution source for analytics. */
  source?: 'onboarding' | 'hero' | 'nudge' | 'organic';
};

export type OtpVerificationParams = {
  /** Delivery channel for the current OTP. */
  channel: 'phone' | 'email';
  /** Original login/signup identifier email when known. */
  email?: string;
  /** Original login/signup identifier phone when known. */
  phoneE164?: string;
  flow?: 'login' | 'signup';
  signupSource?: SignupParams['source'];
  /** Required when flow is signup (deferred account creation). */
  attemptId?: string;
  availableChannels?: Array<'email' | 'sms'>;
  maskedEmail?: string;
  maskedPhone?: string;
  /** ISO time from start-otp when the next resend is allowed. */
  resendAvailableAt?: string;
};

export type LoginParams = {
  /** Prefill and start a code sign-in for a saved profile. */
  prefillEmail?: string;
  prefillPhoneE164?: string;
  autoStartOtp?: boolean;
  /** Changes on every saved-profile sign-in so a reused Login screen sends a new code. */
  autoStartNonce?: number;
};

export type AuthStackParamList = {
  SavedAccounts: { mode?: 'continue' | 'switch' } | undefined;
  Login: LoginParams | undefined;
  Signup: SignupParams | undefined;
  ResetPassword: undefined;
  OtpVerification: OtpVerificationParams;
  About: undefined;
  DeveloperOptions: undefined;
};

export type SavedAccountsScreenProps = NativeStackScreenProps<AuthStackParamList, 'SavedAccounts'>;

export type LoginScreenProps = NativeStackScreenProps<AuthStackParamList, 'Login'>;
export type SignupScreenProps = NativeStackScreenProps<AuthStackParamList, 'Signup'>;
export type ResetPasswordScreenProps = NativeStackScreenProps<AuthStackParamList, 'ResetPassword'>;
export type OtpVerificationScreenProps = NativeStackScreenProps<AuthStackParamList, 'OtpVerification'>;
export type AboutScreenProps = NativeStackScreenProps<AuthStackParamList, 'About'>;
export type DeveloperOptionsScreenProps = NativeStackScreenProps<
  AuthStackParamList,
  'DeveloperOptions'
>;

/** Params shared by guest and client stacks for catalog item detail. */
export type InventoryItemDetailParams = {
  inventoryItemId: string;
  autoOpenCheckout?: boolean;
  availabilityResult?: 'confirmed' | 'adjusted' | 'unavailable';
  availabilityQuantity?: number;
  /** `restock_alert` when opened from a restock push/link (#343). */
  src?: 'restock_alert';
};

/** Client stack: place order for one catalog line (mirrors web place order). */
export type PlaceOrderParams = {
  inventoryItemId: string;
  variantId?: string;
  quantity?: number;
};

/** After checkout: next steps depend on payment timing (aligned with web OrderConfirmationPage). */
export type CashAdvanceDrawSuccessParams = {
  drawnAmount: number;
  currency: string;
  availableBalance: number;
  remainingCredit: number;
  programName?: string;
};

export type OrderPlacedSuccessParams = {
  /** One or more order numbers (multi-business cart → multiple orders). */
  orderNumbers: string[];
  /** Ids of the placed orders (same order as orderNumbers), so View order opens the right one without a lookup. */
  orderIds?: string[];
  paymentTiming: 'pay_now' | 'pay_at_delivery' | 'pay_at_pickup';
  /** True when payment is already settled (e.g. Stripe automatic capture), so no confirmation is required. */
  paymentCompleted?: boolean;
  /** Manual capture: card authorized at checkout; customer is not charged yet. */
  cardAuthorized?: boolean;
  /** Used for card-authorized copy (agent pickup vs store collect). */
  fulfillment?: 'delivery' | 'pickup' | 'shipping';
  /** MoMo cooked-food pickup: payment is requested after kitchen confirm. */
  cookedFoodPayAfterConfirm?: boolean;
  /** Wording for pay-after copy: kitchen (cooked food) or generic store (flagged-location goods). */
  payAfterCopyVariant?: 'cooked' | 'store';
};

/** Where deposit-fail “Back to checkout” should return. */
export type MobileMoneyCheckoutReturn =
  | { to: 'place-order'; inventoryItemId: string; variantId?: string }
  | { to: 'cart-checkout' };

/** Agent claim hold: wait for the agent to approve Mobile Money. */
export type ClaimAwaitingPaymentParams = {
  orderId: string;
  orderNumber?: string;
  phoneE164: string;
  transactionId: string;
  currency?: string;
};

/** MoMo push pending: wait for customer to approve on their phone. */
export type MobileMoneyAwaitingPaymentParams = {
  orderIds: string[];
  phoneE164: string;
  source: 'checkout' | 'pickup' | 'retry' | 'order-detail';
  /** Optional labels for success navigation after checkout. */
  orderNumbers?: string[];
  /** Passed through to OrderPlacedSuccess after checkout MoMo completes. */
  fulfillment?: 'delivery' | 'pickup' | 'shipping';
  /** Deposit resume flow: true when paying a deposit (not full pay-now). */
  isDepositOrder?: boolean;
  /** Deposit amount being paid (for display). */
  depositAmount?: number;
  /** Remaining amount due after deposit (for display). */
  amountDue?: number;
  /** Currency code (e.g. XAF). */
  currency?: string;
  /** Deposit fail/timeout: return to Place Order or cart checkout. */
  checkoutReturn?: MobileMoneyCheckoutReturn;
  /** Actual destination returned by the retry endpoint (display only). */
  phoneMasked?: string;
  /** Payment started from an order that was confirmed or assigned before payment. */
  deferredPayment?: boolean;
  /** Client-initiated doorstep payment for a unified Pay on delivery order. */
  doorstepPayment?: boolean;
  /** The client selected a different number for this doorstep payment. */
  doorstepCustomPhone?: boolean;
};

/** Guest shell: root stack (tabs + item detail). */
export type CollectionDetailParams = { slug: string };

export type StoreDetailParams = {
  businessId: string;
  /** Merchant preview chrome + owner catalog visibility. */
  previewMode?: boolean;
  /** Opened from Foods: show this location's cooked-food menu (the restaurant page). */
  foodOnly?: boolean;
  /** Keep the classic store page even with foodOnly (restaurant page had no menu). */
  classic?: boolean;
};

/** Restaurant page (Food): header and menu of one restaurant location. */
export type RestaurantMenuParams = { locationId: string };

/** Exports seller directory: the Into / From context the list was opened from. */
export type ExportSellersParams = {
  direction: 'into' | 'from';
  marketCode?: string | null;
  originCode?: string | null;
};

/** Export-only seller page (one business location, export items only). */
export type ExportSellerParams = ExportSellersParams & {
  businessLocationId: string;
  /** Shown while the header loads. */
  name?: string;
};

export type StoresListParams = {
  partnersOnly?: boolean;
  businessId?: string;
};

export type RentalRequestParams = {
  listingId: string;
  startDate?: string;
  endDate?: string;
  startTime?: string;
  endTime?: string;
};

export type GuestRootStackParamList = {
  GuestTabs: NavigatorScreenParams<GuestTabParamList> | undefined;
  InventoryItemDetail: InventoryItemDetailParams;
  CollectionDetail: CollectionDetailParams;
  StoresList: StoresListParams | undefined;
  StoreDetail: StoreDetailParams;
  RestaurantMenu: RestaurantMenuParams;
  ExportSellers: ExportSellersParams;
  ExportSeller: ExportSellerParams;
  Cart:
    | {
        reorderBanner?: 'business_closed' | 'address_invalid';
      }
    | undefined;
  RentalListingDetail: {
    listingId: string;
    startDate?: string;
    endDate?: string;
    startTime?: string;
    endTime?: string;
    openRequest?: boolean;
  };
  RentalRequest: RentalRequestParams;
  CategoriesBrowse: undefined;
  AssistantChat: { context?: AssistantContext; prefill?: string } | undefined;
};

/** Guest shell: one Home tab (lane menu: rentals, exports, shop, food) + reels + auth stack. */
export type GuestTabParamList = {
  GuestHome:
    | {
        segment?: 'all' | 'food' | 'rentals' | 'exports';
        category?: string;
        categoryRequestId?: number;
      }
    | undefined;
  GuestReels: undefined;
  GuestAuth: NavigatorScreenParams<AuthStackParamList>;
};

export type ClientMainTabParamList = {
  ClientBrowse:
    | {
        segment?: 'all' | 'food' | 'rentals' | 'exports';
        category?: string;
        categoryRequestId?: number;
      }
    | undefined;
  ClientSearch: undefined;
  ClientReels: undefined;
  ClientRentals: { segment?: 'action_needed' | 'upcoming' | 'active' | 'past' } | undefined;
  ClientOrders: undefined;
  ClientMenu: undefined;
};

export type ClientRootStackParamList = {
  ClientMainTabs: NavigatorScreenParams<ClientMainTabParamList> | undefined;
  /** Shop or Food lane opens the unified search screen. Rentals search stays on its lane. */
  ClientCatalogSearch: { foodOnly?: boolean } | undefined;
  NotificationsCenter: undefined;
  DeliveryConfirm: { orderId: string; source?: 'push' | 'wa' | 'sms' | 'in_app' };
  InventoryItemDetail: InventoryItemDetailParams;
  CategoriesBrowse: undefined;
  CollectionDetail: CollectionDetailParams;
  StoresList: StoresListParams | undefined;
  StoreDetail: StoreDetailParams;
  RestaurantMenu: RestaurantMenuParams;
  ExportSellers: ExportSellersParams;
  ExportSeller: ExportSellerParams;
  PlaceOrder: PlaceOrderParams;
  Cart:
    | {
        reorderBanner?: 'business_closed' | 'address_invalid';
      }
    | undefined;
  CartCheckout:
    | {
        deliveryAddressId?: string;
        fulfillmentMethod?: 'delivery' | 'pickup' | 'shipping';
      }
    | undefined;
  OrderPlacedSuccess: OrderPlacedSuccessParams;
  MobileMoneyAwaitingPayment: MobileMoneyAwaitingPaymentParams;
  OrderDetail: {
    orderId: string;
    openMessages?: boolean;
    highlightMessageId?: string;
    rate?: 'agent' | 'item';
    /** Where Back should land when stack history is ambiguous. */
    backTo?: 'orders' | 'home';
  };
  OrderMessages: {
    orderId: string;
    highlightMessageId?: string;
    draftMessage?: string;
  };
  Profile: { editWebsite?: boolean } | undefined;
  MyRatings: undefined;
  ManageRecipients: undefined;
  UserLikes: { filter?: 'all' | 'back_in_stock' } | undefined;
  FollowingStores: undefined;
  ClientProductInterest: undefined;
  ProductInterestSuccess: undefined;
  ClientExportOrders: undefined;
  ClientExportOrderDetail: { orderId: string };
  ExportOrderSubmitted: { orderId: string; bcNumber?: string };
  NotificationPreferences: undefined;
  SavedAccounts: { mode?: 'continue' | 'switch' };
  AccountManagement: undefined;
  Documents: undefined;
  Terms: undefined;
  Privacy: undefined;
  FAQ: undefined;
  AssistantChat: { context?: AssistantContext; prefill?: string } | undefined;
  Messages: undefined;
  ThreadDetail: { threadId: string };
  ItemConversation: { conversationId: string; justSent?: boolean };
  SupportTickets:
    | { bookingNumber?: string; rentalBookingId?: string; create?: boolean }
    | undefined;
  ClientAccounts: undefined;
  UserPurchaseCredits: undefined;
  UserPaymentPrograms: undefined;
  CashAdvanceDrawSuccess: CashAdvanceDrawSuccessParams;
  RentalListingDetail: {
    listingId: string;
    startDate?: string;
    endDate?: string;
    startTime?: string;
    endTime?: string;
    openRequest?: boolean;
  };
  RentalRequest: RentalRequestParams;
  RentalRequestSubmitted: { requestId?: string; inspectionPolicyVersion?: number | null };
  RentalReserved: { bookingId: string };
  ModifyRentalRequest: { requestId: string };
  ClientMyRentals:
    | { notice?: 'updated'; segment?: 'action_needed' | 'upcoming' | 'active' | 'past' }
    | undefined;
  RentalBookingDetail: { bookingId: string };
  ClientInspection: { bookingId: string; stage: 'pickup' | 'return' };
  RentalRateBooking: { bookingId: string };
  NotificationPermission: undefined;
  EnrollPersonaExplain: EnrollPersonaParams;
  EnrollPersonaSetup: EnrollPersonaParams;
  EnrollPersonaRoleIntro: EnrollPersonaParams;
  EnrollPersonaSuccess: EnrollPersonaParams;
};

export type ClientAppNavScreen = keyof ClientRootStackParamList | keyof ClientMainTabParamList;

export type BusinessMainTabParamList = {
  BusinessDashboard: undefined;
  BusinessOrders:
    | {
        cashReconciliation?: boolean;
        /** Queue chip to preselect (e.g. Prep from the pay-after confirm dialog). */
        queue?: 'confirm' | 'prep' | 'pickup' | 'issues' | 'all';
        locationId?: string;
        locationName?: string;
        /** Home "Today" tap-through: open on this period. */
        initialPeriod?: 'today' | 'yesterday' | '7d' | '30d' | 'all';
        /** Home "Today" tap-through: Orders or By item. */
        initialView?: 'orders' | 'items';
        /** Changes on every tap so a mounted Orders tab applies the params again. */
        salesNavAt?: number;
        /** Changes when Home or a store opens Orders, so the location filter resets. */
        ordersNavAt?: number;
      }
    | undefined;
  BusinessCatalog:
    | {
        locationId?: string;
        moderationStatus?: 'rejected' | 'proposal_pending';
        /** Rentals studio tab when the catalog shows rentals. */
        tab?: 'catalog' | 'requests' | 'schedule';
        /** Both focus: which side of the Items | Rentals switch to show. */
        segment?: 'items' | 'rentals';
      }
    | undefined;
  /** Rent focus: rental requests (and the hand-over schedule). */
  BusinessRequests: { tab?: 'requests' | 'schedule' } | undefined;
  /** Locations with per-location stats; opens the detail when there is one. */
  BusinessLocations: undefined;
  BusinessMenu: undefined;
};

export type BusinessPickupPaymentAwaitingParams = {
  orderId: string;
  phoneE164: string;
  orderNumber?: string;
  amount?: string;
};

export type BusinessRootStackParamList = {
  /** Home → attention "See all", Menu → My store → Store readiness. */
  BusinessTodo: undefined;
  /** Home → Admin (admins only). */
  BusinessAdminHub: undefined;
  /** Menu → Grow → Reels (reels_enabled); was the Reels tab. */
  BusinessReelsFeed: undefined;
  BusinessMainTabs: NavigatorScreenParams<BusinessMainTabParamList> | undefined;
  NotificationsCenter: undefined;
  BusinessOrdersList:
    | {
        cashReconciliation?: boolean;
        queue?: 'confirm' | 'prep' | 'pickup' | 'issues' | 'all';
        initialPeriod?: 'today' | 'yesterday' | '7d' | '30d' | 'all';
        initialView?: 'orders' | 'items';
        salesNavAt?: number;
      }
    | undefined;
  BusinessOrderDetail: { orderId: string; openMessages?: boolean; highlightMessageId?: string };
  OrderMessages: {
    orderId: string;
    highlightMessageId?: string;
    draftMessage?: string;
  };
  BusinessPickupPaymentAwaiting: BusinessPickupPaymentAwaitingParams;
  BusinessFailedDeliveriesList: undefined;
  BusinessFailedPickupsList: undefined;
  BusinessRefundsList: undefined;
  BusinessLocationsList:
    | { transferRequestId?: string; hoursUpdated?: boolean }
    | undefined;
  BusinessLocationDetail: { locationId: string };
  BusinessLocationSettings: { locationId?: string } | undefined;
  BusinessTeam: undefined;
  BusinessLocationForm: { locationId?: string };
  BusinessLocationSection: { locationId: string; section: string };
  BusinessLocationHours: { locationId: string };
  BusinessLocationTables: { locationId: string; locationName?: string };
  BusinessLocationDedicatedAgents: { locationId: string };
  DedicatedPostingForm: { locationId: string; slotKey?: SlotKey };
  DedicatedApplicants: { locationId: string; postingId: string };
  BusinessItemsList:
    | { locationId?: string; moderationStatus?: 'rejected' | 'proposal_pending' }
    | undefined;
  BusinessAddItemFromImage: { locationId?: string; returnToDashboard?: boolean } | undefined;
  BusinessImportFromUrl: { locationId?: string } | undefined;
  BusinessItemDetail: { itemId: string; savedMessage?: string };
  BusinessItemEditor: {
    itemId: string;
    section: 'photos' | 'basics' | 'price' | 'stock' | 'delivery';
  };
  BusinessItemAiProposal: { itemId: string };
  BusinessAiImageCleanupReview: { jobId: string };
  /** focusJobId: open that job's item in the pager once the inbox has loaded. */
  BusinessReviewQueue: { focusJobId?: string } | undefined;
  BusinessReviewItem: { itemIds: string[]; index: number };
  BusinessStockAvailabilityConfirm: { messageId: string };
  /** In-app store poster; params come from BusinessStoreQrCard so the screen needs no request. */
  BusinessStorePoster: { locationId: string; locationName: string; storeUrl: string; posterUrl: string };
  BusinessRentalsStudio:
    | {
        tab?: 'catalog' | 'requests' | 'schedule';
        moderationStatus?: 'rejected' | 'proposal_pending';
      }
    | undefined;
  BusinessProductInterest: undefined;
  BusinessExportOrders: undefined;
  BusinessExportOrderDetail: { orderId: string };
  AdminExportOrderDetail: { orderId: string };
  BusinessAddRentalFromImage: { returnToDashboard?: boolean } | undefined;
  BusinessRentalItemDetail: { itemId: string };
  BusinessRentalItemActivity: { itemId: string };
  BusinessRentalItemEdit: { itemId: string };
  BusinessRentalAddListing: { itemId: string };
  BusinessRentalAiProposal: { listingId: string };
  BusinessRentalBookingDetail: { bookingId: string };
  BusinessRentalRequestDetail: { requestId: string };
  BusinessInspection: { bookingId: string; stage: 'pickup' | 'return' };
  AdminRentalListingsModeration: undefined;
  AdminRentalAiReviews: undefined;
  AdminItemModeration: undefined;
  AdminContentReports: undefined;
  AdminReelModeration: undefined;
  AdminReelAiReviews: undefined;
  AdminItemAiReviews: { reviewId?: string; openedAt?: number } | undefined;
  AdminItemsBrowser: undefined;
  AdminItemDetail: { itemId: string };
  AdminBusinessesList: undefined;
  AdminBusinessVerification: { businessId: string };
  AdminPerformance: undefined;
  BusinessReferralReview: { businessId: string };
  BusinessReferredBusinesses: undefined;
  ReferralBonus: { campaignId: string };
  AdminUsers: undefined;
  AdminBroadcasts: undefined;
  AdminDedicatedAgents: undefined;
  AdminWhatsAppInbox: undefined;
  AdminWhatsAppConversation: { conversationId: string };
  AdminOrders: undefined;
  AdminOrderDetail: { orderId: string };
  AdminCredits: undefined;
  AccountRecharge: undefined;
  BusinessAccounts: undefined;
  UserPurchaseCredits: undefined;
  UserPaymentPrograms: undefined;
  CashAdvanceDrawSuccess: CashAdvanceDrawSuccessParams;
  BusinessAiTokens: { returnItemId?: string } | undefined;
  BusinessGiftAiTokens: undefined;
  BusinessAddReel:
    | {
        subjectType?: 'item' | 'rental';
        subjectId?: string;
      }
    | undefined;
  /** `playReelId` opens that reel's player straight away (dashboard card). */
  BusinessMyReels: { playReelId?: string } | undefined;
  BusinessReelAiSubmitted: undefined;
  BusinessReelUploadSubmitted: undefined;
  BusinessReelAiTokens: undefined;
  /** Boost ads: My boosts, new boost (or resume a draft / fix a rejected ad), one boost. */
  /** businessId: set when a superuser boosts another business (businessName is only for the banner). */
  BusinessBoosts: { businessId?: string; businessName?: string } | undefined;
  BusinessBoostCreate:
    | { locationId?: string; boostId?: string; mode?: 'fix'; step?: 'pay'; businessId?: string; businessName?: string }
    | undefined;
  BusinessBoostDetail: { boostId: string; cancelled?: boolean; businessId?: string; businessName?: string };
  /** Superuser: pick a business to boost. */
  AdminBoostBusinessPicker: undefined;
  BusinessClientCities: undefined;
  BusinessInsights: undefined;
  BusinessMerchantAgreement: undefined;
  BusinessSetupStepSuccess: {
    step: 'agreement' | 'identity' | 'mobileMoney' | 'payouts' | 'catalog';
    variant?: 'continue' | 'complete';
    isRental?: boolean;
  };
  BusinessConfigurePayments: undefined;
  BusinessMobilePaymentPhones: undefined;
  StoresList: StoresListParams | undefined;
  StoreDetail: StoreDetailParams;
  RestaurantMenu: RestaurantMenuParams;
  Profile: { editWebsite?: boolean } | undefined;
  MyRatings: undefined;
  NotificationPreferences: undefined;
  SavedAccounts: { mode?: 'continue' | 'switch' };
  AccountManagement: undefined;
  Documents: { returnToDashboard?: boolean } | undefined;
  Terms: undefined;
  Privacy: undefined;
  FAQ: undefined;
  AssistantChat: { context?: AssistantContext; prefill?: string } | undefined;
  Messages: undefined;
  ThreadDetail: { threadId: string };
  ItemConversation: { conversationId: string; justSent?: boolean };
  SupportTickets:
    | { bookingNumber?: string; rentalBookingId?: string; create?: boolean }
    | undefined;
  NotificationPermission: undefined;
  EnrollPersonaExplain: EnrollPersonaParams;
  EnrollPersonaSetup: EnrollPersonaParams;
  EnrollPersonaRoleIntro: EnrollPersonaParams;
  EnrollPersonaSuccess: EnrollPersonaParams;
};

export type BusinessAppNavScreen = keyof BusinessRootStackParamList | keyof BusinessMainTabParamList;

export type DelegateMainTabParamList = {
  DelegateOrders: undefined;
  DelegateMenu: undefined;
};

export type DelegateRootStackParamList = {
  DelegateMainTabs: NavigatorScreenParams<DelegateMainTabParamList> | undefined;
  DelegateOrdersList: undefined;
  DelegateOrderDetail: {
    orderId: string;
    openMessages?: boolean;
    highlightMessageId?: string;
  };
  OrderMessages: {
    orderId: string;
    highlightMessageId?: string;
    draftMessage?: string;
  };
  BusinessLocationDedicatedAgents: { locationId: string };
  DedicatedPostingForm: { locationId: string; slotKey?: SlotKey };
  DedicatedApplicants: { locationId: string; postingId: string };
  DelegateFailedDeliveries: undefined;
  DelegateFailedPickups: undefined;
};

export type DelegateAppNavScreen =
  | keyof DelegateRootStackParamList
  | keyof DelegateMainTabParamList;

export type AccountManagementScreenProps = NativeStackScreenProps<
  ClientRootStackParamList,
  'AccountManagement'
>;

export type { AgentRootStackParamList, AgentMainTabParamList } from './AgentRootNavigator';
