import { resolvePublicAppUrl, toAppOrigin } from './public-app-url';
import { Logger } from '@nestjs/common';
import {
  DEFAULT_TEST_PHONE_SUFFIX,
  isProductionRuntime,
  parseTestAllowlist,
} from '../auth/test-user-bypass.util';

export interface DatabaseConfig {
  url: string;
}

export interface HasuraConfig {
  endpoint: string;
  adminSecret: string;
}

export interface AwsConfig {
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  s3BucketName?: string;
  s3BucketRegion?: string;
  cloudWatchLogGroup?: string;
  cloudWatchLogStream?: string;
  enableCloudWatch?: boolean;
}

export interface JwtConfig {
  secret: string;
  expiresIn: string;
}

export interface CorsConfig {
  origin: string;
}

export interface AppConfig {
  port: number;
  nodeEnv: string;
  logLevel: string;
}

export interface EmailConfig {
  host: string;
  port: number;
  user: string;
  pass: string;
  resendApiKey?: string;
  resendFromEmail?: string;
}

export interface RedisConfig {
  host: string;
  port: number;
  password?: string;
  /** Set REDIS_TLS=true when ElastiCache transit encryption is on. */
  tls?: boolean;
}

export interface CatalogCacheConfig {
  enabled: boolean;
}

export interface ExternalApiConfig {
  googleMapsApiKey?: string;
  stripeSecretKey?: string;
  stripePublishableKey?: string;
}

export interface MtnMomoConfig {
  subscriptionKey?: string;
  apiKey?: string;
  apiUserId?: string;
  targetEnvironment?: string;
  collectionPrimaryKey?: string;
  collectionSecondaryKey?: string;
  disbursementPrimaryKey?: string;
  disbursementSecondaryKey?: string;
  remittancePrimaryKey?: string;
  remittanceSecondaryKey?: string;
  callbackUrl?: string;
  /** MTN_MOMO_BASE_URL: host called; independent of the target environment. */
  baseUrl?: string;
  /** MTN_MOMO_CURRENCY: default currency (sandbox EUR, otherwise XAF). */
  currency?: string;
  /** MTN_MOMO_WEBHOOK_SECRET: signs the per-request callback token. */
  webhookSecret?: string;
  /** Per-product credentials; see mtn-momo/mtn-momo.config.ts for fallbacks. */
  collection?: MtnMomoProductEnv;
  disbursement?: MtnMomoProductEnv;
  remittance?: MtnMomoProductEnv;
}

export interface MtnMomoProductEnv {
  subscriptionKey?: string;
  apiUserId?: string;
  apiKey?: string;
}

/** Orange Money Core APIs (api-s1.orange.cm) — OAuth + Core X-AUTH-TOKEN. */
export interface OrangeMomoConfig {
  baseUrl: string;
  oauthTokenUrl: string;
  /** `password` (username/password in body) or `client_credentials` (body only grant_type). */
  oauthGrantType: 'password' | 'client_credentials';
  customerKey: string;
  customerSecret: string;
  apiUsername: string;
  apiPassword: string;
  /** Partner channel short MSISDN for mpPay. */
  channelMsisdn: string;
  /** Public URL Orange calls for mp notifications (e.g. https://dev.api.rendasua.com/api/orange-momo/webhook). */
  callbackUrl: string;
  /** Merchant channel PIN for mp/cash-in/cash-out; defaults to `2222` if unset. */
  channelPin: string;
}

export interface AirtelMoneyConfig {
  clientId?: string;
  clientSecret?: string;
  targetEnvironment?: string;
  callbackUrl?: string;
  country?: string;
  currency?: string;
  disbursementPrimaryKey?: string;
  disbursementSecondaryKey?: string;
  remittancePrimaryKey?: string;
  remittanceSecondaryKey?: string;
}

export interface Auth0TestUsersConfig {
  enabled: boolean;
  emailConnection: string;
  phoneConnection: string;
  password: string;
  emailDomain: string;
  /** Extra exact test emails outside the test domain (AUTH0_TEST_EMAIL_ALLOWLIST). */
  emailAllowlist: string[];
  /** Extra exact test phones besides the suffix rule (AUTH0_TEST_PHONE_ALLOWLIST). */
  phoneAllowlist: string[];
  /** Digit suffix for test phones (AUTH0_TEST_PHONE_SUFFIX, default `0000`). */
  phoneSuffix: string;
}

export interface Auth0SocialConfig {
  googleConnection: string;
  appleConnection: string;
  googleWebClientId: string;
  googleIosClientId: string;
  appleServicesId: string;
  appleTeamId: string;
  appleKeyId: string;
  applePrivateKey: string;
  callbackUrl: string;
  stateSecret: string;
}

export interface Auth0Config {
  domain: string;
  audience: string;
  clientId?: string;
  clientSecret?: string;
  /** Public Auth0 Native application used for mobile native social sign-in. */
  nativeClientId?: string;
  managementClientId?: string;
  managementClientSecret?: string;
  testUsers: Auth0TestUsersConfig;
  social?: Auth0SocialConfig;
}

export interface AuthOtpConfig {
  sendCapsEnabled: boolean;
  codeTtlSeconds: number;
  resendCooldownSeconds: number;
  destinationCap10Min: number;
  destinationCap24H: number;
  identifierCap10Min: number;
  identifierCap24H: number;
  ipCap1Hour: number;
}

export interface OrderConfig {
  /** Minutes to wait before payment timeout cancellation (default 10). Used by wait-and-execute state machine. */
  paymentTimeoutWaitMinutes?: number;
  /** When true, post-delivery refunds route to Stripe/wallet engine (default true). */
  refundsV2Enabled?: boolean;
  /** Default merchant accept window in seconds when business.acceptance_timeout_seconds is null (ASAP). Launch default: 2700 (45m). */
  acceptanceTimeoutSeconds: number;
  /** Default confirm window (seconds) after future-order activation. Launch default: 2700 (45m). */
  futureAcceptanceTimeoutSeconds: number;
  /** Default minutes before prep start to activate acceptance SLA. */
  orderActivationLeadMinutes: number;
  /** Grace seconds after no_response before auto-decline. Launch default: 300 (5m). */
  acceptanceGraceSeconds: number;
  /** Default estimated prep minutes before Busy adds. Launch default: 30. */
  defaultEstimatedPrepMinutes: number;
  /**
   * Hours after cooked-food MoMo confirm before unpaid orders auto-cancel.
   * Env: ORDER_COOKED_FOOD_UNPAID_CANCEL_HOURS (default 3).
   */
  cookedFoodUnpaidCancelHours: number;
  /**
   * Minutes after confirm before an UNPAID pay-after order of stock-tracked goods
   * (per-location pay_at_confirm) auto-cancels and releases reserved stock.
   * Env: ORDER_PAY_AFTER_GOODS_UNPAID_CANCEL_MINUTES (default 45).
   */
  payAfterGoodsUnpaidCancelMinutes: number;
  /** Minutes added per Busy tap. */
  busyExtraPrepMinutes: number;
  /** Cap on busy_extra_prep_minutes. */
  busyExtraPrepCapMinutes: number;
  /** Minutes to snooze the incoming-order interrupt after Busy. */
  busyInterruptSnoozeMinutes: number;
  /** Auto-decline count (30d) to enter demote tier. */
  reliabilityDemoteAutoDeclines: number;
  /** Auto-decline count (30d) to enter restrict tier. */
  reliabilityRestrictAutoDeclines: number;
  /** Auto-decline count (30d) to suspend merchant. */
  reliabilitySuspendAutoDeclines: number;
  /** Daily cleanup cron: hours after window end / unpaid age before action (default 24). */
  cleanupGraceHours: number;
  /** Max orders processed per cleanup bucket per cron run. */
  cleanupBatchLimit: number;
  /** When false, OrderCleanupCronService no-ops. */
  cleanupEnabled: boolean;
  /** Days a store-pickup order may stay ready_for_pickup before auto-cancel. */
  storePickupCancelDays: number;
  /** Hours between client store-pickup reminder pushes. */
  storePickupReminderHours: number;
  /** When false, StorePickupReminderCronService no-ops. */
  storePickupReminderEnabled: boolean;
  /** Travel minutes added to prep for ASAP delivery ETA. */
  asapTravelBufferMinutes: number;
  /** Grace minutes after ready for ASAP pickup-by. */
  asapPickupGraceMinutes: number;
  /** Extra minutes that must remain before close to offer ASAP. */
  asapCloseBufferMinutes: number;
  /** Travel minutes for ASAP + fast delivery. */
  asapFastTravelBufferMinutes: number;
}

/** When agent has an active delivery, location update interval in ms (default 60s). */
export interface AgentTrackingConfig {
  activeDeliveryIntervalMs: number;
}

export interface GoogleCacheConfig {
  enabled: boolean;
  ttl: number; // Time to live in seconds
}

export interface OpenAIConfig {
  /** Used only for product image cleanup/edits (OpenAI Images API). */
  apiKey: string;
}

export interface BedrockConfig {
  /**
   * Region for Bedrock Runtime Converse (chat/vision) and embeddings.
   * Must NEVER inherit AWS_REGION — prefer us-east-1 for Nova.
   * Default: us-east-1.
   */
  region: string;
  /** Default Converse chat/vision model ID (e.g. amazon.nova-lite-v1:0). */
  chatModel: string;
  /** Titan embeddings model ID (default amazon.titan-embed-text-v1, 1536d). */
  embeddingModel: string;
}

/** Channel-agnostic conversational AI assistant (WhatsApp + in-app chat). */
export interface AssistantConfig {
  /** Master switch for the assistant service and HTTP chat endpoint. */
  enabled: boolean;
  /** Auto-reply to unmatched inbound WhatsApp text via the assistant. */
  whatsappRepliesEnabled: boolean;
  /** Optional Converse model override; falls back to bedrock.chatModel. */
  model: string;
  /** Max prior messages included in a WhatsApp conversation context. */
  maxHistoryMessages: number;
  /** Max tool-use iterations per turn. */
  maxToolIterations: number;
  /** Cap on outbound WhatsApp reply length (characters). */
  whatsappMaxReplyChars: number;
}

export interface InventorySearchConfig {
  minSimilarity: number;
  matchLimit: number;
  queryCacheTtlMs: number;
  /**
   * When false, catalog search uses lexical fallback only (safe during Titan
   * embedding backfill). Set true after `embed_items.py` finishes.
   */
  embeddingsSearchEnabled: boolean;
}

export type ImageValidationModerationProvider = 'none' | 'rekognition' | 'openai';

/** Product image validation pipeline (local checks + optional vision / moderation). */
export interface ImageValidationConfig {
  /** Master switch for the pre-upload image validation check. Default off: the check is slow over the network, so it is skipped unless explicitly enabled. */
  enabled: boolean;
  /** Bedrock vision for soft checks (product size, clutter, text). Default off for cost control. */
  enableVision: boolean;
  /** When true, fail validation if vision was required but unavailable. Default off. */
  requireVision: boolean;
  /** Blocking content moderation provider. Default none (Tier A). */
  moderationProvider: ImageValidationModerationProvider;
  timeoutMs: number;
  /** Rekognition label confidence threshold (0–100). */
  rekognitionMinConfidence: number;
}

export interface MyPVitConfig {
  baseUrl: string;
  merchantSlug: string;
  airtelSecretKey: string; // RENAMED from secretKey
  moovSecretKey: string; // NEW
  environment: 'test' | 'production';
  callbackUrlCode: string;
  secretRefreshUrlCode: string;
  airtelMerchantOperationAccountCode: string; // RENAMED from merchantOperationAccountCode
  moovMerchantOperationAccountCode: string; // NEW
  paymentEndpointCode: string;
  /** Path segment for MyPVit status API (e.g. `/CODE/status/...`). */
  statusEndpointCode: string;
}

export interface FreemopayConfig {
  baseUrl: string;
  appKey: string;
  secretKey: string;
  callbackUrl: string;
  /** DEV ONLY: mock collections/withdrawals by amount threshold (< 2000 XAF = success, >= 2000 XAF = fail). Never enabled in production. */
  amountMockEnabled: boolean;
  /**
   * DEV ONLY (#545, D7): with the amount mock on, collections to these payer numbers stay
   * PENDING forever (no auto-callback) to simulate a stuck / unanswered MoMo prompt.
   * Ignored unless amountMockEnabled, which is hard-off in production.
   */
  mockPendingPhones: string[];
}

export interface FedaPayConfig {
  /** 'sandbox' or 'live'. Forced to 'sandbox' if production check detects non-prod. */
  environment: 'sandbox' | 'live';
  /** FedaPay API secret key (sk_sandbox_... or sk_live_...). */
  secretKey: string;
  /** FedaPay API public key (pk_sandbox_... or pk_live_...). Used client-side only. */
  publicKey: string;
  /** Webhook signing secret for X-FEDAPAY-SIGNATURE verification (wh_sandbox_... or wh_...). */
  webhookSecret: string;
  /** Backend callback URL for collections (transactions). */
  callbackUrl: string;
  /** Backend callback URL for payouts (dépôts). */
  payoutCallbackUrl: string;
  /** DEV ONLY: mock collections/payouts by amount threshold. Never enabled in production. */
  mockEnabled: boolean;
  /**
   * DEV ONLY: with mock enabled, transactions to these payer numbers stay PENDING
   * forever (no auto-callback) to simulate stuck MoMo prompts.
   * Ignored unless mockEnabled, which is hard-off in production.
   */
  mockPendingPhones: string[];
}

export interface StripeConfig {
  /** Secret API key (sk_...). */
  secretKey: string;
  /** Publishable key (pk_...) exposed to clients. */
  publishableKey: string;
  /** Webhook signing secret for the main payments webhook (whsec_...). */
  webhookSecret: string;
  /** Webhook signing secret for the Connect account webhook (whsec_...). */
  connectWebhookSecret: string;
  /** Connect platform client id (ca_...), optional for OAuth flows. */
  connectClientId: string;
  /** Stripe API version pinned for the SDK. */
  apiVersion: string;
  /** Base public web app URL used to build hosted-page return/refresh URLs. */
  appBaseUrl: string;
  /** ISO 3166-1 alpha-2 country codes routed to Stripe (uppercase). */
  enabledCountries: string[];
  /** When true, pay-now order payments use manual capture (authorize then capture on agent assign). */
  manualCaptureEnabled: boolean;
  /** Optional ISO country allowlist for manual capture; empty = all Stripe-enabled countries. */
  manualCaptureCountries: string[];
  /** Hours before auth expiry to warn / auto-cancel uncaptured authorized orders. */
  authExpiryGraceHours: number;
  /** Hours an authorized order may stay ready_for_pickup without agent before auto-cancel. */
  authorizedNoAgentTimeoutHours: number;
  /** When true, Stripe Tax is applied on Stripe-rail checkout for supported countries. */
  taxEnabled: boolean;
  /** ISO country codes where Stripe Tax is active (subset of enabledCountries). */
  taxCountries: string[];
  /** Rendasua's Canadian GST/HST registration number, printed on receipts and statements. Empty = not printed. */
  gstNumber: string;
  /** Rendasua's Quebec QST registration number, printed on receipts and statements. Empty = not printed. */
  qstNumber: string;
}

export interface NotificationConfig {
  orderStatusChangeEnabled: boolean;
}

/**
 * Diaspora checkout: a payer in a Stripe country buys for a recipient in a
 * mobile-money country. Money still lands on the platform Stripe balance and
 * settles to the merchant from the internal ledger on agent pickup.
 */
export interface DiasporaConfig {
  /** Master switch for payer-aware rail selection and the recipient block at checkout. */
  enabled: boolean;
  /**
   * ISO 3166-1 alpha-2 payer countries allowed to pay by card for a
   * mobile-money merchant. Empty means "reuse stripe.enabledCountries".
   */
  payerCountries: string[];
  /**
   * Indicative FX rates for checkout presentment only, keyed `FROM:TO`
   * (e.g. `XAF:CAD`). Never used for settlement — see issue #178.
   */
  fxRates: Record<string, number>;
}

/** Client rating prompts (rate agent on completion, rate item after delay). */
export interface RatingConfig {
  /** Days after order completion before the client is prompted to rate the item(s). */
  itemRatingDelayDays: number;
}

/** Push-based delivery offers to the closest eligible agents. */
export interface OrderOffersConfig {
  /** Seconds an offer remains acceptable before it expires. */
  ttlSeconds: number;
  /** Maximum number of closest agents that receive the offer per round. */
  maxAgents: number;
  /** Minutes before the scheduled delivery/pickup window that agent dispatch opens. */
  dispatchLeadMinutes: number;
  /**
   * Round 1 (closest agents) search radius in km. Null (env unset) means the
   * country `delivery_availability_radius_km`, the same radius checkout uses,
   * so round 1 only reaches agents that made delivery available.
   */
  round1RadiusKm: number | null;
  /**
   * Round 2 (escalated) search radius in km. Null (env unset) means the same
   * radius as round 1, so nothing widens unless OFFER_ROUND2_RADIUS_KM is set.
   * Never narrower than round 1.
   */
  round2RadiusKm: number | null;
  /** Seconds to wait after a round's offers expire before escalating/finalizing. */
  roundGapSeconds: number;
}

/** Checkout-time delivery availability gate (rule-based). */
export interface DeliveryAvailabilityConfig {
  /**
   * When true (default), POST /orders rejects delivery orders whose
   * availability evaluation fails. Set DELIVERY_AVAILABILITY_ENFORCE=false to
   * disable the hard gate (rollback lever) while keeping evaluation/logging.
   */
  enforceEnabled: boolean;
  /**
   * Agents whose last GPS update (`agent_locations.updated_at`) is older than
   * this many minutes are not eligible: no checkout availability, no nearby
   * badge, no offers. AGENT_LOCATION_MAX_AGE_MINUTES; default 0 = off
   * (DEV sets 30 in .env.development).
   */
  agentLocationMaxAgeMinutes: number;
}

/** Shared secret for Lambda → Nest internal notification routes (e.g. SMS). */
export interface NotificationsInternalConfig {
  apiKey: string;
}

export interface PushConfig {
  vapidPublicKey: string;
  vapidPrivateKey: string;
  enabled: boolean;
  /** Optional EAS access token for Expo push API auth (recommended for production) */
  expoAccessToken?: string;
}

export interface MessagingConfig {
  /**
   * When true, order-message push notifications are targeted to the resolved
   * recipient only (mentioned user or default route). When false (default),
   * the legacy broadcast-to-all-participants behavior is preserved.
   * Enable in staging first; flip to true in production after verification.
   */
  targetedRoutingEnabled: boolean;
}

export interface SmsConfig {
  enabled: boolean;
  twilioAccountSid: string;
  twilioAuthToken: string;
  twilioPhoneNumber: string;
}

export interface TwilioVerifyConfig {
  accountSid: string;
  authToken: string;
  serviceSid: string;
}

/** MTN SMS v3 API (api.mtn.com) — OAuth + short code from opco. */
export interface MtnSmsConfig {
  clientId: string;
  clientSecret: string;
  serviceCode: string;
  baseUrl: string;
  senderAddress?: string;
}

/** Orange SMS API (api.orange.com) — OAuth client credentials + SMS messaging. */
export interface OrangeSmsConfig {
  clientId: string;
  clientSecret: string;
  /** E.164 or `tel:+...` URI; default `tel:+717445`. */
  senderNumber: string;
  senderName: string;
  baseUrl: string;
}

export interface PdfEndpointConfig {
  apiToken: string;
  sandbox: boolean;
}

export interface MerchantLifecycleConfig {
  /** When false, skips checkout-time merchant eligibility gate (emergency rollback). */
  checkoutGateEnabled: boolean;
}

export interface BoldSignConfig {
  /** When false, uses legacy in-app agreement flow. */
  enabled: boolean;
  apiKey: string;
  baseUrl: string;
  /** Shared secret sent in X-BOLDSIGN-WEBHOOK-SECRET header for webhook auth. */
  webhookSigningSecret: string;
  reminderIntervalDays: number;
  expirationDays: number;
}

export interface RentalAiReviewConfig {
  /** Master switch for async AI auto-review of rental listings. */
  enabled: boolean;
  /** Bedrock Converse model for listing review (defaults to BEDROCK_CHAT_MODEL). */
  model: string;
}

export interface ItemAiReviewConfig {
  /** Master switch for async AI auto-review of sale items. */
  enabled: boolean;
  /** Bedrock Converse model for item review (defaults to BEDROCK_CHAT_MODEL). */
  model: string;
}

export interface MuxConfig {
  tokenId: string;
  tokenSecret: string;
  webhookSecret: string;
}

export interface ReelsConfig {
  bucketName: string;
  cloudFrontDomain: string;
  mediaQueueUrl: string;
  dailyQuota: number;
  /** Minutes before in-progress reels can be cancelled / force-retried. */
  stuckAfterMinutes: number;
  /** Daily cron that auto-generates one platform-sponsored AI reel. */
  autoGenerateEnabled: boolean;
  /** Cron expression (UTC). Default 08:00 daily. */
  autoGenerateCron: string;
}

export interface VeoConfig {
  /** Env default tier: fast | standard */
  tier: string;
  /** Optional full model id override (wins over tier). */
  modelOverride: string;
  resolution: string;
  durationSeconds: number;
  aspectRatio: string;
}

export interface RunwayConfig {
  apiKey: string;
  apiVersion: string;
  modelFast: string;
  modelStandard: string;
}

export interface VideoGenerationConfig {
  primaryProvider: string;
  fallbackProviders: string[];
  enableFallback: boolean;
}

export interface ReelAiReviewConfig {
  enabled: boolean;
  model: string;
  queueUrl: string;
}

export interface GeminiConfig {
  apiKey: string;
}

export interface IdDocumentAiReviewConfig {
  /** Master switch for AI auto-approval of identity document uploads. */
  enabled: boolean;
  /** Bedrock Converse model for ID name matching (defaults to BEDROCK_CHAT_MODEL). */
  model: string;
}

export interface ShopifyCommerceConfig {
  apiKey: string;
  apiSecret: string;
  scopes: string;
  apiVersion: string;
  appUrl: string;
}

export interface CommerceIntegrationsConfig {
  tokenEncryptionKey: string;
  oauthStateSecret: string;
  /** Process sync jobs inline when SQS is unavailable (dev/test). */
  processSyncInline: boolean;
  shopify: ShopifyCommerceConfig;
}

export interface MetaConversionsConfig {
  /** When false, CAPI calls are no-ops. */
  enabled: boolean;
  pixelId: string;
  accessToken: string;
  apiVersion: string;
  /** When set, events go to Events Manager Test Events stream. */
  testEventCode: string;
}

/** Token for Meta Commerce Manager scheduled catalog feed URL (`?token=`). Empty disables the endpoint. */
export interface FacebookCatalogFeedConfig {
  token: string;
}

/**
 * Boost ads (Marketing API). When accessToken, adAccountId or pageId is empty the backend
 * uses the stub client (no Meta calls). The real client only ever creates PAUSED objects.
 */
export interface MetaMarketingConfig {
  /**
   * System-user token with ads_management, ads_read, pages_manage_ads, catalog_management
   * (Secrets Manager). The system user must have catalog MANAGE (not only ADVERTISE) on META_CATALOG_ID.
   */
  accessToken: string;
  /** CAD ad account id, digits only or act_<id>. */
  adAccountId: string;
  /** Business Manager id that owns the ad account. */
  businessId?: string;
  /** Rendasua Facebook Page id (ads run under it). */
  pageId: string;
  /** Rendasua Instagram account id (optional; Facebook-only placements when empty). */
  instagramUserId: string;
  /** When set, every call sends appsecret_proof. */
  appSecret: string;
  apiVersion: string;
  /** Meta catalog fed by /api/feeds/facebook-catalog.csv; boost ads are catalog ads on it. */
  catalogId: string;
  /** Meta app id of the Rendasua app (catalog ad deep links and CONTENT_VIEW optimisation). */
  appId: string;
  /** App store URLs Meta knows the app by (ad set promoted_object.object_store_urls). */
  appStoreUrls: string[];
}

/** WhatsApp Cloud API (webhook verify + business-initiated messages). */
export interface WhatsAppConfig {
  /** Shared secret entered in Meta "Verify token"; empty rejects verification. */
  webhookVerifyToken: string;
  /** Permanent or system user access token for Graph API. */
  accessToken: string;
  /** WhatsApp Business phone number ID used in `/PHONE_NUMBER_ID/messages`. */
  phoneNumberId: string;
  /** Graph API version, e.g. v25.0. */
  apiVersion: string;
  /** App secret for `X-Hub-Signature-256` webhook verification + action tokens. */
  appSecret: string;
  /**
   * Send MARKETING templates through the Marketing Messages API
   * (`/PHONE_NUMBER_ID/marketing_messages`) for better delivery. Requires the
   * WABA to have signed the MM API Terms of Service; leave false until then, as
   * Cloud API still carries non-optimized marketing.
   */
  marketingMessagesApiEnabled: boolean;
  /** Master switch for product WhatsApp notifications (templates). Default false when unset. */
  notificationsEnabled: boolean;
}

export interface MobileAppConfig {
  /** Semver floor — clients below this must update (empty = no force). */
  minVersion: string;
  /** Semver soft prompt — clients below this see dismissible update (empty = none). */
  recommendedVersion: string;
}

export interface Configuration {
  GOOGLE_MAPS_API_KEY: string;
  GOOGLE_CACHE_ENABLED: boolean;
  GOOGLE_CACHE_TTL: number;
  /** Public web app origin (no trailing slash); OG canonical URLs and share HTML. */
  publicWebAppUrl: string;
  /** Public app origin (app.rendasua.com / dev-app.rendasua.com); links into the app. */
  publicAppUrl: string;
  /** Shared secret for Auth0 Actions to authenticate API calls. */
  AUTH0_ACTIONS_SHARED_SECRET: string;
  mobileApp: MobileAppConfig;
  app: AppConfig;
  database: DatabaseConfig;
  hasura: HasuraConfig;
  aws: AwsConfig;
  jwt: JwtConfig;
  cors: CorsConfig;
  email: EmailConfig;
  redis: RedisConfig;
  catalogCache: CatalogCacheConfig;
  externalApi: ExternalApiConfig;
  mtnMomo: MtnMomoConfig;
  orangeMomo: OrangeMomoConfig;
  airtelMoney: AirtelMoneyConfig;
  mypvit: MyPVitConfig;
  freemopay: FreemopayConfig;
  fedapay: FedaPayConfig;
  stripe: StripeConfig;
  order: OrderConfig;
  agentTracking: AgentTrackingConfig;
  auth0: Auth0Config;
  authOtp: AuthOtpConfig;
  googleCache: GoogleCacheConfig;
  openai: OpenAIConfig;
  gemini: GeminiConfig;
  bedrock: BedrockConfig;
  assistant: AssistantConfig;
  inventorySearch: InventorySearchConfig;
  imageValidation: ImageValidationConfig;
  notification: NotificationConfig;
  notificationsInternal: NotificationsInternalConfig;
  diaspora: DiasporaConfig;
  rating: RatingConfig;
  orderOffers: OrderOffersConfig;
  deliveryAvailability: DeliveryAvailabilityConfig;
  push: PushConfig;
  messaging: MessagingConfig;
  sms: SmsConfig;
  twilioVerify: TwilioVerifyConfig;
  mtnSms: MtnSmsConfig;
  orangeSms: OrangeSmsConfig;
  pdfEndpoint: PdfEndpointConfig;
  merchantLifecycle: MerchantLifecycleConfig;
  boldsign: BoldSignConfig;
  rentalAiReview: RentalAiReviewConfig;
  itemAiReview: ItemAiReviewConfig;
  reels: ReelsConfig;
  mux: MuxConfig;
  veo: VeoConfig;
  runway: RunwayConfig;
  videoGeneration: VideoGenerationConfig;
  reelAiReview: ReelAiReviewConfig;
  idDocumentAiReview: IdDocumentAiReviewConfig;
  commerceIntegrations: CommerceIntegrationsConfig;
  metaConversions: MetaConversionsConfig;
  facebookCatalogFeed: FacebookCatalogFeedConfig;
  metaMarketing: MetaMarketingConfig;
  whatsapp: WhatsAppConfig;
}

function parseImageValidationModerationProvider(
  value: string | undefined
): ImageValidationModerationProvider {
  const normalized = value?.trim().toLowerCase();
  if (normalized === 'rekognition' || normalized === 'openai') {
    return normalized;
  }
  return 'none';
}

function parseCsvProviders(value: string | undefined): string[] {
  const raw = value?.trim();
  if (!raw) return ['runway'];
  return raw
    .split(',')
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);
}

/** Parses `XAF:CAD=0.00224,XAF:USD=0.00165` into a rate lookup. */
function parseDiasporaFxRates(value: string | undefined): Record<string, number> {
  const rates: Record<string, number> = {};
  for (const entry of (value || '').split(',')) {
    const [pair, rate] = entry.split('=');
    const key = pair?.trim().toUpperCase();
    const parsed = Number(rate);
    if (!key || !/^[A-Z]{3}:[A-Z]{3}$/.test(key)) continue;
    if (!Number.isFinite(parsed) || parsed <= 0) continue;
    rates[key] = parsed;
  }
  return rates;
}

const configLogger = new Logger('Configuration');

/** Warn once at startup when an env value is set but cannot be parsed. */
function warnUnparseable(name: string | undefined, value: string, using: string) {
  if (!name) return;
  configLogger.warn(
    `${name}=${JSON.stringify(value)} cannot be parsed; using ${using}`
  );
}

/** Positive number from env, or null when unset/blank/invalid (invalid warns). */
export function parseOptionalPositiveNumber(
  value: string | undefined,
  name?: string
): number | null {
  if (value == null || value.trim() === '') return null;
  const parsed = Number(value);
  if (Number.isFinite(parsed) && parsed > 0) return parsed;
  warnUnparseable(name, value, 'the default (unset)');
  return null;
}

/** Non-negative integer from env, or the fallback when unset/invalid (invalid warns). */
export function parseNonNegativeInt(
  value: string | undefined,
  fallback: number,
  name?: string
): number {
  if (value == null || value.trim() === '') return fallback;
  const parsed = Number(value);
  if (Number.isInteger(parsed) && parsed >= 0) return parsed;
  warnUnparseable(name, value, String(fallback));
  return fallback;
}

// Secrets are now loaded in main.ts before NestJS starts
// This function is synchronous and reads from process.env
export default (): Configuration => {
  const mypvitEnvironment =
    (process.env.MYPVIT_ENVIRONMENT as 'test' | 'production') || 'test';

  return {
    GOOGLE_MAPS_API_KEY: process.env.GOOGLE_MAPS_API_KEY || '',
    GOOGLE_CACHE_ENABLED: process.env.GOOGLE_CACHE_ENABLED !== 'false', // Default to true
    GOOGLE_CACHE_TTL: parseInt(process.env.GOOGLE_CACHE_TTL || '86400', 10), // Default to 1 day
    publicWebAppUrl: (
      process.env.PUBLIC_WEB_APP_URL || 'https://rendasua.com'
    ).replace(/\/$/, ''),
    publicAppUrl: resolvePublicAppUrl(),
    AUTH0_ACTIONS_SHARED_SECRET: process.env.AUTH0_ACTIONS_SHARED_SECRET || '',
    mobileApp: {
      minVersion: (process.env.MOBILE_APP_MIN_VERSION || '').trim(),
      recommendedVersion: (
        process.env.MOBILE_APP_RECOMMENDED_VERSION || ''
      ).trim(),
    },
    airtelMoney: {
      clientId:
        process.env.AIRTEL_MONEY_CLIENT_ID ??
        '80d9a954-e12a-43a8-8fd5-7dcb926ce6af',
      clientSecret: process.env.AIRTEL_MONEY_CLIENT_SECRET ?? '',
      targetEnvironment:
        process.env.AIRTEL_MONEY_TARGET_ENVIRONMENT ?? 'sandbox',
      callbackUrl: process.env.AIRTEL_MONEY_CALLBACK_URL ?? '',
      country: process.env.AIRTEL_MONEY_COUNTRY ?? 'UG',
      currency: process.env.AIRTEL_MONEY_CURRENCY ?? 'UGX',
      disbursementPrimaryKey:
        process.env.AIRTEL_MONEY_DISBURSEMENT_PRIMARY_KEY ?? '',
      disbursementSecondaryKey:
        process.env.AIRTEL_MONEY_DISBURSEMENT_SECONDARY_KEY ?? '',
      remittancePrimaryKey:
        process.env.AIRTEL_MONEY_REMITTANCE_PRIMARY_KEY ?? '',
      remittanceSecondaryKey:
        process.env.AIRTEL_MONEY_REMITTANCE_SECONDARY_KEY ?? '',
    },
    mypvit: {
      baseUrl: process.env.MYPVIT_BASE_URL || 'https://api.mypvit.pro',
      merchantSlug: process.env.MYPVIT_MERCHANT_SLUG || 'MR_1755783875',
      airtelSecretKey: process.env.AIRTEL_MYPVIT_SECRET_KEY || '', // RENAMED
      moovSecretKey: process.env.MOOV_MYPVIT_SECRET_KEY || '', // NEW
      environment: mypvitEnvironment,
      callbackUrlCode: process.env.MYPVIT_CALLBACK_URL_CODE || 'FJXSU',
      secretRefreshUrlCode:
        process.env.MYPVIT_SECRET_REFRESH_URL_CODE || 'TRUVU',
      // No hard-coded fallback (QA #593 S3): MyPVitService refuses to start without both
      // codes, so payments and the secret-refresh webhook always use the same accounts.
      airtelMerchantOperationAccountCode:
        process.env.MYPVIT_AIRTEL_MERCHANT_OPERATION_ACCOUNT_CODE?.trim() || '',
      moovMerchantOperationAccountCode:
        process.env.MYPVIT_MOOV_MERCHANT_OPERATION_ACCOUNT_CODE?.trim() || '',
      paymentEndpointCode:
        process.env.MYPVIT_PAYMENT_ENDPOINT_CODE || 'X5T3RIBYQUDFBZSH',
      statusEndpointCode:
        process.env.MYPVIT_STATUS_ENDPOINT_CODE ||
        (mypvitEnvironment === 'production'
          ? 'XI1OVAQBUCK8WEJC'
          : 'RYXA6SLFNRBFFQJX'),
    },
    freemopay: {
      baseUrl: process.env.FREEMOPAY_BASE_URL || 'https://api-v2.freemopay.com',
      appKey:
        process.env.FREEMOPAY_APP_KEY || '5b084323-3fff-47e4-bbcb-a1970efe3051',
      secretKey: process.env.FREEMOPAY_SECRET_KEY || '',
      callbackUrl: process.env.FREEMOPAY_CALLBACK_URL || '',
      // Hard production safety: mock can ONLY be enabled in non-production runtimes
      amountMockEnabled:
        process.env.FREEMOPAY_AMOUNT_MOCK === 'true' &&
        !isProductionRuntime(process.env),
      mockPendingPhones: (
        process.env.FREEMOPAY_MOCK_PENDING_PHONES ?? '237650000099,237690000099'
      )
        .split(',')
        .map((p) => p.replace(/\D/g, ''))
        .filter((p) => p.length >= 8),
    },
    fedapay: {
      environment:
        (process.env.FEDAPAY_ENV as 'sandbox' | 'live') === 'live' &&
        isProductionRuntime(process.env)
          ? 'live'
          : 'sandbox',
      secretKey: process.env.FEDAPAY_SECRET_KEY || '',
      publicKey: process.env.FEDAPAY_PUBLIC_KEY || '',
      webhookSecret: process.env.FEDAPAY_WEBHOOK_SECRET || '',
      callbackUrl: process.env.FEDAPAY_CALLBACK_URL || '',
      payoutCallbackUrl: process.env.FEDAPAY_PAYOUT_CALLBACK_URL || '',
      // Hard production safety: mock can ONLY be enabled in non-production runtimes
      mockEnabled:
        process.env.FEDAPAY_MOCK === 'true' && !isProductionRuntime(process.env),
      mockPendingPhones: (process.env.FEDAPAY_MOCK_PENDING_PHONES ?? '')
        .split(',')
        .map((p) => p.replace(/\D/g, ''))
        .filter((p) => p.length >= 8),
    },
    stripe: {
      secretKey: process.env.STRIPE_SECRET_KEY || '',
      publishableKey:
        process.env.STRIPE_PUBLISHABLE_KEY ||
        'pk_test_51TmILnLBaKicCErK28cHNMBxBBgho2lxbim2RfW7x4Zy5iVD8e1J9a16CvLiSdKvtTjjdQYxC4dcsxmSxIqb8Jj0009QRBgqT2',
      webhookSecret: process.env.STRIPE_WEBHOOK_SECRET || '',
      connectWebhookSecret: process.env.STRIPE_CONNECT_WEBHOOK_SECRET || '',
      connectClientId:
        process.env.STRIPE_CONNECT_CLIENT_ID ||
        'ca_UlqXfWRsY9mhe2wRVzdnvLLB7LlCjqx4',
      apiVersion: process.env.STRIPE_API_VERSION || '2024-06-20',
      appBaseUrl: process.env.STRIPE_APP_BASE_URL
        ? toAppOrigin(process.env.STRIPE_APP_BASE_URL)
        : resolvePublicAppUrl(),
      enabledCountries: (process.env.STRIPE_ENABLED_COUNTRIES || 'CA,US,PH')
        .split(',')
        .map((c) => c.trim().toUpperCase())
        .filter((c) => c.length === 2),
      manualCaptureEnabled:
        process.env.STRIPE_MANUAL_CAPTURE_ENABLED === 'true',
      manualCaptureCountries: (
        process.env.STRIPE_MANUAL_CAPTURE_COUNTRIES || ''
      )
        .split(',')
        .map((c) => c.trim().toUpperCase())
        .filter((c) => c.length === 2),
      authExpiryGraceHours: parseInt(
        process.env.STRIPE_AUTH_EXPIRY_GRACE_HOURS || '24',
        10
      ),
      authorizedNoAgentTimeoutHours: parseInt(
        process.env.STRIPE_AUTHORIZED_NO_AGENT_TIMEOUT_HOURS || '48',
        10
      ),
      taxEnabled: process.env.STRIPE_TAX_ENABLED === 'true',
      taxCountries: (process.env.STRIPE_TAX_COUNTRIES || 'CA')
        .split(',')
        .map((c) => c.trim().toUpperCase())
        .filter((c) => c.length === 2),
      gstNumber: (process.env.RENDASUA_GST_NUMBER || '').trim(),
      qstNumber: (process.env.RENDASUA_QST_NUMBER || '').trim(),
    },
    app: {
      port: parseInt(process.env.PORT || '3000', 10),
      nodeEnv: process.env.NODE_ENV || 'development',
      logLevel: process.env.LOG_LEVEL || 'debug',
    },
    database: {
      url:
        process.env.DATABASE_URL ||
        'postgresql://username:password@localhost:5432/rendasua',
    },
    hasura: {
      endpoint:
        process.env.HASURA_GRAPHQL_ENDPOINT ||
        'http://localhost:8080/v1/graphql',
      adminSecret:
        process.env.HASURA_GRAPHQL_ADMIN_SECRET || 'myadminsecretkey',
    },
    aws: {
      region: process.env.AWS_REGION || 'ca-central-1',
      accessKeyId: process.env.AWS_ACCESS_KEY_ID || '',
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || '',
      s3BucketName: process.env.S3_BUCKET_NAME,
      s3BucketRegion:
        process.env.S3_BUCKET_REGION ||
        process.env.AWS_REGION ||
        'ca-central-1',
      cloudWatchLogGroup:
        process.env.CLOUDWATCH_LOG_GROUP || 'rendasua-backend-logs',
      cloudWatchLogStream: process.env.CLOUDWATCH_LOG_STREAM || 'application',
      enableCloudWatch: process.env.ENABLE_CLOUDWATCH === 'true',
    },
    jwt: {
      secret: process.env.JWT_SECRET || 'your_jwt_secret_key',
      expiresIn: process.env.JWT_EXPIRES_IN || '24h',
    },
    cors: {
      origin: process.env.CORS_ORIGIN || 'http://localhost:4200',
    },
    email: {
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port: parseInt(process.env.SMTP_PORT || '587', 10),
      user: process.env.SMTP_USER || '',
      pass: process.env.SMTP_PASS || '',
      resendApiKey: process.env.RESEND_API_KEY,
      resendFromEmail:
        process.env.RESEND_FROM_EMAIL || 'Rendasua <noreply@rendasua.com>',
    },
    redis: {
      host: process.env.REDIS_HOST || (process.env.NODE_ENV === 'development' && !process.env.DEPLOYMENT_ENV ? 'localhost' : ''),
      port: parseInt(process.env.REDIS_PORT || '6379', 10),
      password: process.env.REDIS_PASSWORD,
      tls: process.env.REDIS_TLS === 'true',
    },
    catalogCache: {
      enabled: process.env.CATALOG_REDIS_CACHE_ENABLED === 'true',
    },
    externalApi: {
      googleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY,
      stripeSecretKey: process.env.STRIPE_SECRET_KEY,
      stripePublishableKey: process.env.STRIPE_PUBLISHABLE_KEY,
    },
    mtnMomo: {
      subscriptionKey: process.env.MTN_MOMO_SUBSCRIPTION_KEY || '',
      apiKey: process.env.MTN_MOMO_API_KEY || '',
      apiUserId: process.env.MTN_MOMO_API_USER_ID,
      targetEnvironment: process.env.MTN_MOMO_TARGET_ENVIRONMENT || 'sandbox',
      collectionPrimaryKey: process.env.MTN_MOMO_COLLECTION_PRIMARY_KEY || '',
      collectionSecondaryKey:
        process.env.MTN_MOMO_COLLECTION_SECONDARY_KEY || '',
      disbursementPrimaryKey:
        process.env.MTN_MOMO_DISBURSEMENT_PRIMARY_KEY || '',
      disbursementSecondaryKey:
        process.env.MTN_MOMO_DISBURSEMENT_SECONDARY_KEY || '',
      remittancePrimaryKey: process.env.MTN_MOMO_REMITTANCE_PRIMARY_KEY || '',
      remittanceSecondaryKey:
        process.env.MTN_MOMO_REMITTANCE_SECONDARY_KEY || '',
      callbackUrl: process.env.MTN_MOMO_CALLBACK_URL,
      baseUrl: process.env.MTN_MOMO_BASE_URL,
      currency: process.env.MTN_MOMO_CURRENCY,
      webhookSecret: process.env.MTN_MOMO_WEBHOOK_SECRET,
      collection: {
        subscriptionKey: process.env.MTN_MOMO_COLLECTION_SUBSCRIPTION_KEY,
        apiUserId: process.env.MTN_MOMO_COLLECTION_API_USER_ID,
        apiKey: process.env.MTN_MOMO_COLLECTION_API_KEY,
      },
      disbursement: {
        subscriptionKey: process.env.MTN_MOMO_DISBURSEMENT_SUBSCRIPTION_KEY,
        apiUserId: process.env.MTN_MOMO_DISBURSEMENT_API_USER_ID,
        apiKey: process.env.MTN_MOMO_DISBURSEMENT_API_KEY,
      },
      remittance: {
        subscriptionKey: process.env.MTN_MOMO_REMITTANCE_SUBSCRIPTION_KEY,
        apiUserId: process.env.MTN_MOMO_REMITTANCE_API_USER_ID,
        apiKey: process.env.MTN_MOMO_REMITTANCE_API_KEY,
      },
    },
    orangeMomo: {
      baseUrl:
        process.env.ORANGE_MOMO_BASE_URL ||
        'https://api-s1.orange.cm/omcoreapis/1.0.2',
      oauthTokenUrl:
        process.env.ORANGE_MOMO_OAUTH_TOKEN_URL ||
        'https://api-s1.orange.cm/token',
      oauthGrantType:
        process.env.ORANGE_MOMO_OAUTH_GRANT_TYPE === 'client_credentials'
          ? 'client_credentials'
          : 'password',
      customerKey: process.env.ORANGE_MOMO_CUSTOMER_KEY || '',
      customerSecret: process.env.ORANGE_MOMO_CUSTOMER_SECRET || '',
      apiUsername: process.env.ORANGE_MOMO_API_USERNAME || '',
      apiPassword: process.env.ORANGE_MOMO_API_PASSWORD || '',
      channelMsisdn: process.env.ORANGE_MOMO_CHANNEL_MSISDN || '',
      callbackUrl:
        process.env.ORANGE_MOMO_CALLBACK_URL ||
        (process.env.API_BASE_URL
          ? `${process.env.API_BASE_URL.replace(
              /\/$/,
              ''
            )}/api/orange-momo/webhook`
          : ''),
      channelPin: process.env.ORANGE_MOMO_CHANNEL_PIN || '2222',
    },
    order: {
      paymentTimeoutWaitMinutes: parseInt(
        process.env.PAYMENT_TIMEOUT_WAIT_MINUTES || '10',
        10
      ),
      refundsV2Enabled:
        process.env.REFUNDS_V2_ENABLED !== 'false' &&
        process.env.REFUNDS_V2_ENABLED !== '0',
      acceptanceTimeoutSeconds: parseInt(
        process.env.ORDER_ACCEPTANCE_TIMEOUT_SECONDS || '2700',
        10
      ),
      futureAcceptanceTimeoutSeconds: parseInt(
        process.env.ORDER_FUTURE_ACCEPTANCE_TIMEOUT_SECONDS || '2700',
        10
      ),
      orderActivationLeadMinutes: parseInt(
        process.env.ORDER_ACTIVATION_LEAD_MINUTES || '30',
        10
      ),
      acceptanceGraceSeconds: parseInt(
        process.env.ORDER_ACCEPTANCE_GRACE_SECONDS || '900',
        10
      ),
      defaultEstimatedPrepMinutes: parseInt(
        process.env.ORDER_DEFAULT_ESTIMATED_PREP_MINUTES || '30',
        10
      ),
      cookedFoodUnpaidCancelHours: parseInt(
        process.env.ORDER_COOKED_FOOD_UNPAID_CANCEL_HOURS || '3',
        10
      ),
      payAfterGoodsUnpaidCancelMinutes: parseInt(
        process.env.ORDER_PAY_AFTER_GOODS_UNPAID_CANCEL_MINUTES || '45',
        10
      ),
      busyExtraPrepMinutes: parseInt(
        process.env.ORDER_BUSY_EXTRA_PREP_MINUTES || '20',
        10
      ),
      busyExtraPrepCapMinutes: parseInt(
        process.env.ORDER_BUSY_EXTRA_PREP_CAP_MINUTES || '60',
        10
      ),
      busyInterruptSnoozeMinutes: parseInt(
        process.env.ORDER_BUSY_INTERRUPT_SNOOZE_MINUTES || '15',
        10
      ),
      reliabilityDemoteAutoDeclines: parseInt(
        process.env.RELIABILITY_DEMOTE_AUTO_DECLINES || '5',
        10
      ),
      reliabilityRestrictAutoDeclines: parseInt(
        process.env.RELIABILITY_RESTRICT_AUTO_DECLINES || '8',
        10
      ),
      reliabilitySuspendAutoDeclines: parseInt(
        process.env.RELIABILITY_SUSPEND_AUTO_DECLINES || '12',
        10
      ),
      cleanupGraceHours: parseInt(
        process.env.ORDER_CLEANUP_GRACE_HOURS || '24',
        10
      ),
      cleanupBatchLimit: parseInt(
        process.env.ORDER_CLEANUP_BATCH_LIMIT || '100',
        10
      ),
      cleanupEnabled:
        process.env.ORDER_CLEANUP_ENABLED !== 'false' &&
        process.env.ORDER_CLEANUP_ENABLED !== '0',
      storePickupCancelDays: parseInt(
        process.env.ORDER_STORE_PICKUP_CANCEL_DAYS || '7',
        10
      ),
      storePickupReminderHours: parseInt(
        process.env.ORDER_STORE_PICKUP_REMINDER_HOURS || '24',
        10
      ),
      storePickupReminderEnabled:
        process.env.ORDER_STORE_PICKUP_REMINDER_ENABLED !== 'false' &&
        process.env.ORDER_STORE_PICKUP_REMINDER_ENABLED !== '0',
      asapTravelBufferMinutes: parseInt(
        process.env.ORDER_ASAP_TRAVEL_BUFFER_MINUTES || '30',
        10
      ),
      asapPickupGraceMinutes: parseInt(
        process.env.ORDER_ASAP_PICKUP_GRACE_MINUTES || '60',
        10
      ),
      asapCloseBufferMinutes: parseInt(
        process.env.ORDER_ASAP_CLOSE_BUFFER_MINUTES || '15',
        10
      ),
      asapFastTravelBufferMinutes: parseInt(
        process.env.ORDER_ASAP_FAST_TRAVEL_BUFFER_MINUTES || '20',
        10
      ),
    },
    agentTracking: {
      activeDeliveryIntervalMs: parseInt(
        process.env.AGENT_TRACKING_INTERVAL_ACTIVE_MS || '60000',
        10
      ),
    },
    authOtp: {
      sendCapsEnabled: process.env.AUTH_OTP_SEND_CAPS_ENABLED === 'true',
      codeTtlSeconds: parseInt(process.env.AUTH_OTP_CODE_TTL_SECONDS || '600', 10),
      resendCooldownSeconds: parseInt(
        process.env.AUTH_OTP_RESEND_COOLDOWN_SECONDS || '120',
        10
      ),
      destinationCap10Min: 3,
      destinationCap24H: 10,
      identifierCap10Min: 3,
      identifierCap24H: 10,
      ipCap1Hour: 30,
    },
    auth0: {
      domain: process.env.AUTH0_DOMAIN || 'rendasua.ca.auth0.com',
      audience:
        process.env.AUTH0_AUDIENCE || 'https://rendasua.ca.auth0.com/api/v2/',
      clientId: process.env.AUTH0_CLIENT_ID,
      clientSecret: process.env.AUTH0_CLIENT_SECRET,
      nativeClientId: process.env.AUTH0_NATIVE_CLIENT_ID?.trim() || undefined,
      managementClientId: process.env.AUTH0_MGMT_CLIENT_ID || '',
      managementClientSecret: process.env.AUTH0_MGMT_CLIENT_SECRET || '',
      testUsers: {
        // SECURITY: Test users are ONLY enabled when explicitly set to 'true',
        // and never when NODE_ENV or DEPLOYMENT_ENV is 'production'.
        enabled:
          process.env.AUTH0_TEST_USERS_ENABLED === 'true' &&
          !isProductionRuntime(process.env),
        emailConnection:
          process.env.AUTH0_TEST_USERS_EMAIL_CONNECTION || 'Email-Test-Users',
        phoneConnection:
          process.env.AUTH0_TEST_USERS_PHONE_CONNECTION || 'Phone-Test-Users',
        // SECURITY: Hardcoded default password removed
        // Must be set explicitly via AUTH0_TEST_USER_PASSWORD env var
        password: process.env.AUTH0_TEST_USER_PASSWORD || '',
        emailDomain: process.env.AUTH0_TEST_EMAIL_DOMAIN || 'rendasua-test.com',
        emailAllowlist: parseTestAllowlist(process.env.AUTH0_TEST_EMAIL_ALLOWLIST),
        phoneAllowlist: parseTestAllowlist(process.env.AUTH0_TEST_PHONE_ALLOWLIST),
        phoneSuffix:
          process.env.AUTH0_TEST_PHONE_SUFFIX || DEFAULT_TEST_PHONE_SUFFIX,
      },
      social: {
        googleConnection:
          process.env.AUTH0_SOCIAL_GOOGLE_CONNECTION || 'google-oauth2',
        appleConnection:
          process.env.AUTH0_SOCIAL_APPLE_CONNECTION || 'apple',
        googleWebClientId: process.env.GOOGLE_OAUTH_WEB_CLIENT_ID || '',
        googleIosClientId: process.env.GOOGLE_OAUTH_IOS_CLIENT_ID || '',
        appleServicesId: process.env.APPLE_SERVICES_ID || '',
        appleTeamId: process.env.APPLE_TEAM_ID || 'A289B23AXW',
        appleKeyId: process.env.APPLE_KEY_ID || '',
        applePrivateKey: process.env.APPLE_PRIVATE_KEY || '',
        callbackUrl:
          process.env.AUTH0_SOCIAL_CALLBACK_URL ||
          `${(process.env.API_PUBLIC_URL || 'http://localhost:3000/api').replace(/\/$/, '')}/auth/social/callback`,
        stateSecret:
          process.env.AUTH0_SOCIAL_STATE_SECRET ||
          process.env.AUTH0_CLIENT_SECRET ||
          '',
      },
    },
    googleCache: {
      enabled: process.env.GOOGLE_CACHE_ENABLED !== 'false', // Default to true
      ttl: parseInt(process.env.GOOGLE_CACHE_TTL || '86400', 10), // Default to 1 day
    },
    openai: {
      apiKey: process.env.OPENAI_API_KEY || '',
    },
    gemini: {
      apiKey: process.env.GEMINI_API_KEY || '',
    },
    bedrock: {
      // Never fall back to AWS_REGION (ca-central-1) — Luna is us-east-1 only.
      region: process.env.BEDROCK_REGION?.trim() || 'us-east-1',
      chatModel:
        process.env.BEDROCK_CHAT_MODEL?.trim() || 'amazon.nova-lite-v1:0',
      embeddingModel:
        process.env.BEDROCK_EMBEDDING_MODEL?.trim() ||
        'amazon.titan-embed-text-v1',
    },
    assistant: {
      enabled: process.env.ASSISTANT_ENABLED === 'true',
      whatsappRepliesEnabled:
        process.env.ASSISTANT_WHATSAPP_REPLIES_ENABLED === 'true',
      model: process.env.ASSISTANT_MODEL?.trim() || '',
      maxHistoryMessages: parseInt(
        process.env.ASSISTANT_MAX_HISTORY_MESSAGES || '10',
        10
      ),
      maxToolIterations: parseInt(
        process.env.ASSISTANT_MAX_TOOL_ITERATIONS || '5',
        10
      ),
      whatsappMaxReplyChars: parseInt(
        process.env.ASSISTANT_WHATSAPP_MAX_REPLY_CHARS || '1200',
        10
      ),
    },
    inventorySearch: {
      minSimilarity: parseFloat(
        process.env.INVENTORY_SEARCH_MIN_SIMILARITY || '0.38'
      ),
      matchLimit: parseInt(
        process.env.INVENTORY_SEARCH_MATCH_LIMIT || '500',
        10
      ),
      queryCacheTtlMs: parseInt(
        process.env.INVENTORY_SEARCH_QUERY_CACHE_TTL_MS || '300000',
        10
      ),
      // Default off until Titan backfill completes post-deploy.
      embeddingsSearchEnabled:
        process.env.BEDROCK_EMBEDDINGS_SEARCH_ENABLED === 'true',
    },
    imageValidation: {
      enabled: process.env.IMAGE_VALIDATION_ENABLED === 'true',
      enableVision: process.env.IMAGE_VALIDATION_ENABLE_VISION === 'true',
      requireVision: process.env.IMAGE_VALIDATION_REQUIRE_VISION === 'true',
      moderationProvider: parseImageValidationModerationProvider(
        process.env.IMAGE_VALIDATION_MODERATION_PROVIDER
      ),
      timeoutMs: parseInt(
        process.env.IMAGE_VALIDATION_TIMEOUT_MS || '5000',
        10
      ),
      rekognitionMinConfidence: parseFloat(
        process.env.IMAGE_VALIDATION_REKOGNITION_MIN_CONFIDENCE || '80'
      ),
    },
    notification: {
      orderStatusChangeEnabled:
        process.env.ORDER_STATUS_NOTIFICATIONS_ENABLED !== 'false',
    },
    notificationsInternal: {
      apiKey: process.env.NOTIFICATIONS_INTERNAL_API_KEY ?? '',
    },
    diaspora: {
      enabled: process.env.DIASPORA_CHECKOUT_ENABLED !== 'false',
      payerCountries: (process.env.DIASPORA_PAYER_COUNTRIES || '')
        .split(',')
        .map((c) => c.trim().toUpperCase())
        .filter((c) => c.length === 2),
      fxRates: parseDiasporaFxRates(process.env.DIASPORA_FX_RATES),
    },
    rating: {
      itemRatingDelayDays: parseInt(
        process.env.ITEM_RATING_DELAY_DAYS || '7',
        10
      ),
    },
    orderOffers: {
      ttlSeconds: parseInt(process.env.OFFER_TTL_SECONDS ?? '180', 10),
      maxAgents: parseInt(process.env.OFFER_MAX_AGENTS ?? '5', 10),
      dispatchLeadMinutes: parseInt(
        process.env.OFFER_DISPATCH_LEAD_MINUTES ?? '30',
        10
      ),
      round1RadiusKm: parseOptionalPositiveNumber(
        process.env.OFFER_ROUND1_RADIUS_KM,
        'OFFER_ROUND1_RADIUS_KM'
      ),
      round2RadiusKm: parseOptionalPositiveNumber(
        process.env.OFFER_ROUND2_RADIUS_KM,
        'OFFER_ROUND2_RADIUS_KM'
      ),
      roundGapSeconds: parseInt(
        process.env.OFFER_ROUND_GAP_SECONDS ??
          process.env.OFFER_TTL_SECONDS ??
          '180',
        10
      ),
    },
    deliveryAvailability: {
      enforceEnabled: process.env.DELIVERY_AVAILABILITY_ENFORCE !== 'false',
      agentLocationMaxAgeMinutes: parseNonNegativeInt(
        process.env.AGENT_LOCATION_MAX_AGE_MINUTES,
        0,
        'AGENT_LOCATION_MAX_AGE_MINUTES'
      ),
    },
    push: {
      vapidPublicKey: process.env.VAPID_PUBLIC_KEY ?? '',
      vapidPrivateKey: process.env.VAPID_PRIVATE_KEY ?? '',
      enabled: process.env.PUSH_NOTIFICATIONS_ENABLED === 'true',
      expoAccessToken: process.env.EXPO_ACCESS_TOKEN,
    },
    messaging: {
      targetedRoutingEnabled:
        process.env.MESSAGING_TARGETED_ROUTING_ENABLED === 'true',
    },
    sms: {
      enabled: process.env.SMS_ENABLED === 'true',
      twilioAccountSid: process.env.TWILIO_ACCOUNT_SID ?? '',
      twilioAuthToken: process.env.TWILIO_AUTH_TOKEN ?? '',
      twilioPhoneNumber: process.env.TWILIO_PHONE_NUMBER ?? '',
    },
    twilioVerify: {
      accountSid: process.env.TWILIO_ACCOUNT_SID ?? '',
      authToken: process.env.TWILIO_ACCOUNT_TOKEN ?? '',
      serviceSid: process.env.TWILIO_VERIFY_SERVICE_SID ?? '',
    },
    mtnSms: {
      clientId: process.env.MTN_SMS_CLIENT_ID ?? '',
      clientSecret: process.env.MTN_SMS_CLIENT_SECRET ?? '',
      serviceCode: process.env.MTN_SMS_SERVICE_CODE ?? '',
      baseUrl: process.env.MTN_SMS_BASE_URL ?? 'https://api.mtn.com',
      senderAddress: process.env.MTN_SMS_SENDER_ADDRESS,
    },
    orangeSms: {
      clientId:
        process.env.ORANGE_SMS_CLIENT_ID ?? process.env.ORANGE_CLIENT_ID ?? '',
      clientSecret:
        process.env.ORANGE_SMS_CLIENT_SECRET ??
        process.env.ORANGE_CLIENT_SECRET ??
        '',
      senderNumber:
        process.env.ORANGE_SENDER_NUMBER ??
        process.env.ORANGE_SMS_SENDER_NUMBER ??
        'tel:+717445',
      senderName:
        process.env.ORANGE_SENDER_NAME ??
        process.env.ORANGE_SMS_SENDER_NAME ??
        'Rendasua',
      baseUrl: process.env.ORANGE_SMS_BASE_URL ?? 'https://api.orange.com',
    },
    pdfEndpoint: {
      apiToken: process.env.PDF_ENDPOINT_TOKEN || '',
      sandbox: process.env.NODE_ENV !== 'production',
    },
    merchantLifecycle: {
      checkoutGateEnabled:
        process.env.MERCHANT_LIFECYCLE_ENABLED !== 'false' &&
        process.env.MERCHANT_CHECKOUT_GATE_ENABLED !== 'false',
    },
    boldsign: {
      enabled: process.env.BOLDSIGN_ENABLED === 'true',
      apiKey: process.env.BOLDSIGN_API_KEY || '',
      // US API. Templates and the API key are on api.boldsign.com, not api-ca.
      baseUrl: (
        process.env.BOLDSIGN_BASE_URL || 'https://api.boldsign.com'
      ).replace(/\/$/, ''),
      webhookSigningSecret: process.env.BOLDSIGN_WEBHOOK_SECRET || '',
      reminderIntervalDays: parseInt(
        process.env.BOLDSIGN_REMINDER_INTERVAL_DAYS || '3',
        10
      ),
      expirationDays: parseInt(
        process.env.BOLDSIGN_EXPIRATION_DAYS || '30',
        10
      ),
    },
    rentalAiReview: {
      enabled: process.env.RENTAL_AI_AUTO_REVIEW_ENABLED === 'true',
      model:
        process.env.RENTAL_AI_REVIEW_MODEL?.trim() ||
        process.env.BEDROCK_CHAT_MODEL?.trim() ||
        'amazon.nova-lite-v1:0',
    },
    itemAiReview: {
      enabled: process.env.ITEM_AI_AUTO_REVIEW_ENABLED === 'true',
      model:
        process.env.ITEM_AI_REVIEW_MODEL?.trim() ||
        process.env.BEDROCK_CHAT_MODEL?.trim() ||
        'amazon.nova-lite-v1:0',
    },
    mux: {
      tokenId: process.env.MUX_TOKEN_ID?.trim() || '',
      tokenSecret: process.env.MUX_TOKEN_SECRET?.trim() || '',
      webhookSecret: process.env.MUX_WEBHOOK_SECRET?.trim() || '',
    },
    reels: {
      bucketName: process.env.REELS_BUCKET_NAME || '',
      cloudFrontDomain: process.env.REELS_CLOUDFRONT_DOMAIN || '',
      mediaQueueUrl: process.env.REEL_MEDIA_QUEUE_URL || '',
      dailyQuota: parseInt(process.env.REELS_DAILY_QUOTA || '10', 10),
      stuckAfterMinutes: parseInt(
        process.env.REELS_STUCK_AFTER_MINUTES || '15',
        10
      ),
      autoGenerateEnabled:
        process.env.REEL_AUTO_GENERATE_ENABLED === 'true',
      autoGenerateCron:
        process.env.REEL_AUTO_GENERATE_CRON?.trim() || '0 8 * * *',
    },
    veo: {
      tier: process.env.VEO_REEL_TIER?.trim() || 'fast',
      modelOverride: process.env.VEO_REEL_MODEL?.trim() || '',
      resolution: process.env.VEO_REEL_RESOLUTION?.trim() || '720p',
      durationSeconds: parseInt(
        process.env.VEO_REEL_DURATION_SECONDS || '8',
        10
      ),
      aspectRatio: process.env.VEO_REEL_ASPECT_RATIO?.trim() || '9:16',
    },
    runway: {
      apiKey:
        process.env.RUNWAY_API_KEY?.trim() ||
        process.env.RUNWAYML_API_SECRET?.trim() ||
        '',
      apiVersion: process.env.RUNWAY_API_VERSION?.trim() || '2024-11-06',
      modelFast: process.env.RUNWAY_VIDEO_MODEL_FAST?.trim() || 'gen4_turbo',
      modelStandard:
        process.env.RUNWAY_VIDEO_MODEL_STANDARD?.trim() || 'gen4.5',
    },
    videoGeneration: {
      // Omni Flash is primary; Runway is backup when Google fails.
      primaryProvider:
        process.env.VIDEO_GENERATION_PRIMARY_PROVIDER?.trim() || 'google',
      fallbackProviders: parseCsvProviders(
        process.env.VIDEO_GENERATION_FALLBACK_PROVIDERS ?? 'runway'
      ),
      enableFallback:
        process.env.VIDEO_GENERATION_ENABLE_FALLBACK !== 'false',
    },
    reelAiReview: {
      enabled: process.env.REEL_AI_AUTO_REVIEW_ENABLED === 'true',
      model:
        process.env.REEL_AI_REVIEW_MODEL?.trim() ||
        process.env.BEDROCK_CHAT_MODEL?.trim() ||
        'amazon.nova-lite-v1:0',
      queueUrl: process.env.REEL_AI_REVIEW_QUEUE_URL || '',
    },
    idDocumentAiReview: {
      enabled: process.env.ID_AI_REVIEW_ENABLED === 'true',
      model:
        process.env.ID_AI_REVIEW_MODEL?.trim() ||
        process.env.BEDROCK_CHAT_MODEL?.trim() ||
        'amazon.nova-lite-v1:0',
    },
    commerceIntegrations: {
      tokenEncryptionKey: process.env.COMMERCE_TOKEN_ENCRYPTION_KEY || '',
      oauthStateSecret:
        process.env.COMMERCE_OAUTH_STATE_SECRET ||
        process.env.SHOPIFY_API_SECRET ||
        '',
      processSyncInline:
        process.env.COMMERCE_SYNC_INLINE === 'true' ||
        process.env.NODE_ENV !== 'production',
      shopify: {
        apiKey: process.env.SHOPIFY_API_KEY || '',
        apiSecret: process.env.SHOPIFY_API_SECRET || '',
        scopes:
          process.env.SHOPIFY_SCOPES ||
          'read_products,read_inventory,write_inventory,read_locations',
        apiVersion: process.env.SHOPIFY_API_VERSION || '2025-10',
        appUrl: process.env.SHOPIFY_APP_URL || '',
      },
    },
    metaConversions: {
      enabled: process.env.META_CAPI_ENABLED === 'true',
      pixelId: process.env.META_PIXEL_ID || '1417910037041468',
      accessToken: process.env.META_CAPI_ACCESS_TOKEN || '',
      apiVersion: process.env.META_CAPI_API_VERSION || 'v21.0',
      testEventCode: process.env.META_CAPI_TEST_EVENT_CODE || '',
    },
    facebookCatalogFeed: {
      token: process.env.FACEBOOK_CATALOG_FEED_TOKEN || '',
    },
    metaMarketing: {
      accessToken: process.env.META_MARKETING_ACCESS_TOKEN || '',
      // Public ids, not secrets (Samuel, 2026-12-16). The ad account belongs to business
      // 1509964527313046; the Page sits in business 521447337351837, so the Page must be usable
      // for ads from the ad account (shared/assigned in Business Manager).
      adAccountId: process.env.META_AD_ACCOUNT_ID || 'act_1464574301829462',
      businessId: process.env.META_BUSINESS_ID || '1509964527313046',
      pageId: process.env.META_PAGE_ID || '392376353968446',
      instagramUserId: process.env.META_INSTAGRAM_USER_ID || '',
      appSecret: process.env.META_APP_SECRET || '',
      apiVersion: process.env.META_MARKETING_API_VERSION || 'v23.0',
      // Public ids from Samuel's "Generic Sales Campaign" template (2026-12-16), not secrets.
      catalogId: process.env.META_CATALOG_ID || '1862738311080751',
      appId: process.env.META_APP_ID || '2312235419578713',
      appStoreUrls: (
        process.env.META_APP_STORE_URLS ||
        'http://play.google.com/store/apps/details?id=com.rendasua.agent,http://itunes.apple.com/app/id6760085423'
      )
        .split(',')
        .map((u) => u.trim())
        .filter(Boolean),
    },
    whatsapp: {
      webhookVerifyToken: process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || '',
      accessToken: process.env.WHATSAPP_ACCESS_TOKEN || '',
      phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID || '1351448634709036',
      apiVersion: process.env.WHATSAPP_API_VERSION || 'v25.0',
      appSecret: process.env.WHATSAPP_APP_SECRET || '',
      notificationsEnabled:
        process.env.WHATSAPP_NOTIFICATIONS_ENABLED === 'true',
      marketingMessagesApiEnabled:
        process.env.WHATSAPP_MARKETING_MESSAGES_API_ENABLED === 'true',
    },
  };
};
