/**
 * Store d'authentification Rendasua Agent (MobX).
 * Login / signup / logout avec auth0DirectService, persistance AsyncStorage @RendasuaAgent:*.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { makeAutoObservable, runInAction } from 'mobx';
import type { RootStore } from './RootStore';
import Auth0DirectService, {
  Auth0User,
  Auth0Tokens,
  SignupData,
} from '../services/auth0DirectService';
import {
  startLoginOtpEmail,
  startLoginOtpSms,
  verifyLoginOtpEmail,
  verifyLoginOtpSms,
} from '../services/rendasuaLoginOtpService';
import { verifySignupOtp } from '../services/rendasuaSignupOtpService';
import { syncExpoPushTokenWithBackend } from '../services/notificationRegistrationService';
import SessionService from '../services/session/SessionService';
import { decodeTokenSubject, socialSessionUser } from '../utils/socialSessionUser';
import SavedAccountService from '../services/savedAccount/SavedAccountService';
import StorageService from '../services/storage/StorageService';
import { STORAGE_KEYS as APP_STORAGE_KEYS } from '../constants/storageKeys';
import { clearDashboardDataCache } from '../utils/dashboardDataCache';
import { invalidateLocationsCache } from '../utils/locationsListCache';
import { clearFailedDeliveryReturnCache } from '../utils/failedDeliveryReturnCache';
import { setPendingBusinessDraft } from '../utils/pendingBusinessDraft';
import type { PendingBusinessLogin } from '../services/pendingBusinessDraftService';
import {
  consumeSocialAddPhonePrompt,
  finishSocialAddPhonePrompt,
  markSocialAddPhonePrompt,
} from '../utils/phoneNumberRequiredEvents';
import type { SocialSignupState } from '../utils/socialSignup';
import type { MobileOnboardingLocationSummary } from '../services/signupDraftService';

const SOCIAL_SIGNUP_KEY = '@RendasuaAgent:pendingSocialSignup';
let socialSignupWrites: Promise<unknown> = Promise.resolve();

const STORAGE_PREFIX = '@RendasuaAgent:';
const STORAGE_KEYS = {
  user: `${STORAGE_PREFIX}user`,
  tokens: `${STORAGE_PREFIX}tokens`,
  isAuthenticated: `${STORAGE_PREFIX}isAuthenticated`,
  profilePhotoUri: `${STORAGE_PREFIX}profilePhotoUri`,
  postAuthResumeInventoryItemId: `${STORAGE_PREFIX}postAuthResumeInventoryItemId`,
  postAuthResumeOrderQuantity: `${STORAGE_PREFIX}postAuthResumeOrderQuantity`,
  postAuthResumeInventoryDetailId: `${STORAGE_PREFIX}postAuthResumeInventoryDetailId`,
  postAuthResumeCartCheckout: `${STORAGE_PREFIX}postAuthResumeCartCheckout`,
  postAuthResumeLikeItemId: `${STORAGE_PREFIX}postAuthResumeLikeItemId`,
  postAuthResumeFollowBusinessId: `${STORAGE_PREFIX}postAuthResumeFollowBusinessId`,
};

export interface User {
  id: string;
  /** Vide si compte téléphone uniquement (passwordless). */
  email: string;
  phoneNumber?: string;
  firstName?: string;
  lastName?: string;
  role?: string;
  email_verified?: boolean;
  picture?: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
}

function storedOrderQuantity(raw: string | null): number {
  const n = Number.parseInt(raw ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

export class AuthStore {
  private rootStore: RootStore;

  isAuthenticated = false;
  isLoading = false;
  user: User | null = null;
  tokens: AuthTokens | null = null;
  /** URI de la photo de profil choisie localement (galerie / appareil). Prioritaire sur user.picture. */
  localProfilePhotoUri: string | null = null;
  error: string | null = null;
  /** ISO time from the last start-otp response when the next resend is allowed. */
  otpResendAvailableAt: string | null = null;
  /** After guest checkout / login, open this catalog item on the client stack once. */
  postAuthResumeInventoryItemId: string | null = null;
  /** Quantity chosen before guest checkout, restored on Place Order. */
  postAuthResumeOrderQuantity: number | null = null;
  /** After login from interest CTA, open InventoryItemDetail (not PlaceOrder). */
  postAuthResumeInventoryDetailId: string | null = null;
  /** After guest signs in from cart checkout, open CartCheckout once. */
  postAuthResumeCartCheckout = false;
  /** After guest taps like then signs in, persist this catalog item like once. */
  postAuthResumeLikeItemId: string | null = null;
  /** After guest taps follow then signs in, persist this business follow once. */
  postAuthResumeFollowBusinessId: string | null = null;
  /** Shown once after signup OTP; not persisted. */
  signupWelcomePending = false;
  socialSignupOnboarding: SocialSignupState | null = null;
  signupWelcomePersona: 'client' | 'agent' | 'business' | null = null;
  businessOnboardingPending = false;
  welcomeBackNotice = false;
  createdOnboardingLocations: MobileOnboardingLocationSummary[] = [];
  openFinishStoreOnDashboard = false;
  /** After welcome: show campaign credit screens when grants exist. */
  signupCreditsPending = false;
  /** After credit reveal "Shop", navigate once persona home mounts. */
  postSignupCreditShop: {
    kind: 'browse' | 'partners' | 'store';
    businessId?: string;
  } | null = null;
  /** Saved account id for the active session. */
  activeSavedAccountId: string | null = null;
  /** Prompt to enable Face ID / fingerprint after OTP login. */
  biometricPromptPending = false;

  constructor(rootStore: RootStore) {
    this.rootStore = rootStore;
    makeAutoObservable(this);
  }

  private schedulePushTokenRegistration(): void {
    void syncExpoPushTokenWithBackend();
  }

  clearError(): void {
    this.error = null;
  }

  private persistSignupWelcome(): void {
    const hasWelcome =
      this.signupWelcomePending ||
      this.signupWelcomePersona != null;
    if (!hasWelcome) {
      void StorageService.remove(APP_STORAGE_KEYS.pendingSignupWelcome);
      return;
    }
    void StorageService.setObject(APP_STORAGE_KEYS.pendingSignupWelcome, {
      pending: this.signupWelcomePending,
      persona: this.signupWelcomePersona,
    });
  }

  setSignupWelcomePending(): void {
    this.signupWelcomePending = true;
    this.persistSignupWelcome();
  }

  setSignupWelcomePersona(persona: 'client' | 'agent' | 'business'): void {
    this.signupWelcomePersona = persona;
    this.persistSignupWelcome();
  }

  get hasSocialSignupOnboarding(): boolean {
    return Boolean(
      this.isAuthenticated &&
        this.socialSignupOnboarding &&
        this.socialSignupOnboarding.userId === this.user?.id
    );
  }

  private setSocialSignupOnboarding(value: SocialSignupState | null): void {
    const previous = this.socialSignupOnboarding;
    this.socialSignupOnboarding = value;
    if (!previous && !value) return;
    const serialized = value ? JSON.stringify(value) : null;
    socialSignupWrites = socialSignupWrites
      .then(() =>
        serialized
          ? AsyncStorage.setItem(SOCIAL_SIGNUP_KEY, serialized)
          : AsyncStorage.removeItem(SOCIAL_SIGNUP_KEY)
      )
      .catch(() => {});
  }

  completeSocialSignupOnboarding(): void {
    if (!this.hasSocialSignupOnboarding) return;
    const prompt = this.socialSignupOnboarding?.promptAddPhone;
    this.setSocialSignupOnboarding(null);
    if (prompt) markSocialAddPhonePrompt();
  }

  updateAgentOnboarding(value: SocialSignupState['agentOnboarding']): void {
    if (!this.hasSocialSignupOnboarding || !this.socialSignupOnboarding) return;
    const next = { ...this.socialSignupOnboarding };
    if (value) next.agentOnboarding = value;
    else delete next.agentOnboarding;
    this.setSocialSignupOnboarding(next);
  }

  startBusinessOnboarding(): void {
    runInAction(() => {
      this.businessOnboardingPending = true;
      this.signupWelcomePending = false;
    });
  }

  completeBusinessOnboarding(locations: MobileOnboardingLocationSummary[]): void {
    runInAction(() => {
      this.businessOnboardingPending = false;
      this.createdOnboardingLocations = locations;
      this.signupWelcomePersona = 'business';
      this.signupWelcomePending = true;
    });
  }

  dismissBusinessOnboarding(): void {
    runInAction(() => {
      this.businessOnboardingPending = false;
    });
  }

  setWelcomeBackNotice(value: boolean): void {
    runInAction(() => {
      this.welcomeBackNotice = value;
    });
  }

  consumeWelcomeBackNotice(): boolean {
    const current = this.welcomeBackNotice;
    if (current) {
      runInAction(() => {
        this.welcomeBackNotice = false;
      });
    }
    return current;
  }

  requestOpenFinishStore(): void {
    runInAction(() => {
      this.openFinishStoreOnDashboard = true;
    });
  }

  consumeOpenFinishStore(): boolean {
    const current = this.openFinishStoreOnDashboard;
    if (current) {
      runInAction(() => {
        this.openFinishStoreOnDashboard = false;
      });
    }
    return current;
  }

  dismissSignupWelcome(): void {
    this.signupWelcomePending = false;
    this.signupWelcomePersona = null;
    this.businessOnboardingPending = false;
    this.welcomeBackNotice = false;
    this.createdOnboardingLocations = [];
    this.openFinishStoreOnDashboard = false;
    this.createdOnboardingLocations = [];
    this.signupCreditsPending = true;
    void StorageService.remove(APP_STORAGE_KEYS.pendingSignupWelcome);
    void StorageService.setObject(APP_STORAGE_KEYS.pendingSignupCredits, {
      pending: true,
    });
  }

  dismissSignupCredits(): void {
    this.signupCreditsPending = false;
    void StorageService.remove(APP_STORAGE_KEYS.pendingSignupCredits);
  }

  setPostSignupCreditShop(
    target: AuthStore['postSignupCreditShop']
  ): void {
    this.postSignupCreditShop = target;
  }

  consumePostSignupCreditShop(): AuthStore['postSignupCreditShop'] {
    const target = this.postSignupCreditShop;
    this.postSignupCreditShop = null;
    return target;
  }

  setActiveSavedAccountId(id: string | null): void {
    this.activeSavedAccountId = id;
  }

  setBiometricPromptPending(pending: boolean): void {
    this.biometricPromptPending = pending;
  }

  private rememberInventoryResume(id: string, quantity: number): void {
    runInAction(() => {
      this.postAuthResumeInventoryItemId = id;
      this.postAuthResumeOrderQuantity = quantity;
      this.postAuthResumeInventoryDetailId = null;
      this.postAuthResumeCartCheckout = false;
    });
  }

  private async persistInventoryResume(id: string, quantity: number): Promise<void> {
    await AsyncStorage.setItem(STORAGE_KEYS.postAuthResumeInventoryItemId, id);
    await AsyncStorage.setItem(STORAGE_KEYS.postAuthResumeOrderQuantity, String(quantity));
    await AsyncStorage.multiRemove([
      STORAGE_KEYS.postAuthResumeInventoryDetailId,
      STORAGE_KEYS.postAuthResumeCartCheckout,
    ]);
  }

  async setPostAuthResumeForInventoryItem(
    inventoryItemId: string,
    quantity = 1
  ): Promise<void> {
    const id = inventoryItemId.trim();
    if (!id) return;
    const qty = Math.max(1, Math.floor(quantity) || 1);
    this.rememberInventoryResume(id, qty);
    await this.persistInventoryResume(id, qty);
  }

  async setPostAuthResumeForInventoryDetail(
    inventoryItemId: string
  ): Promise<void> {
    const id = inventoryItemId.trim();
    if (!id) return;
    runInAction(() => {
      this.postAuthResumeInventoryDetailId = id;
      this.postAuthResumeInventoryItemId = null;
      this.postAuthResumeOrderQuantity = null;
      this.postAuthResumeCartCheckout = false;
    });
    await AsyncStorage.setItem(STORAGE_KEYS.postAuthResumeInventoryDetailId, id);
    await AsyncStorage.multiRemove([
      STORAGE_KEYS.postAuthResumeInventoryItemId,
      STORAGE_KEYS.postAuthResumeOrderQuantity,
      STORAGE_KEYS.postAuthResumeCartCheckout,
    ]);
  }

  async setPostAuthResumeForCartCheckout(): Promise<void> {
    runInAction(() => {
      this.postAuthResumeCartCheckout = true;
      this.postAuthResumeInventoryItemId = null;
      this.postAuthResumeOrderQuantity = null;
      this.postAuthResumeInventoryDetailId = null;
    });
    await AsyncStorage.setItem(STORAGE_KEYS.postAuthResumeCartCheckout, '1');
    await AsyncStorage.multiRemove([
      STORAGE_KEYS.postAuthResumeInventoryItemId,
      STORAGE_KEYS.postAuthResumeOrderQuantity,
      STORAGE_KEYS.postAuthResumeInventoryDetailId,
    ]);
  }

  consumePostAuthResumeForCartCheckout(): boolean {
    const v = this.postAuthResumeCartCheckout;
    runInAction(() => {
      this.postAuthResumeCartCheckout = false;
    });
    void AsyncStorage.removeItem(STORAGE_KEYS.postAuthResumeCartCheckout);
    return v;
  }

  consumePostAuthResumeForInventoryItem(): { id: string; quantity: number } | null {
    const id = this.postAuthResumeInventoryItemId?.trim() || null;
    const quantity = this.postAuthResumeOrderQuantity ?? 1;
    runInAction(() => {
      this.postAuthResumeInventoryItemId = null;
      this.postAuthResumeOrderQuantity = null;
    });
    void AsyncStorage.multiRemove([
      STORAGE_KEYS.postAuthResumeInventoryItemId,
      STORAGE_KEYS.postAuthResumeOrderQuantity,
    ]);
    return id ? { id, quantity } : null;
  }

  consumePostAuthResumeForInventoryDetail(): string | null {
    const id = this.postAuthResumeInventoryDetailId?.trim() || null;
    runInAction(() => {
      this.postAuthResumeInventoryDetailId = null;
    });
    void AsyncStorage.removeItem(STORAGE_KEYS.postAuthResumeInventoryDetailId);
    return id;
  }

  async setPostAuthResumeForLikeItem(itemId: string): Promise<void> {
    const id = itemId.trim();
    if (!id) return;
    runInAction(() => {
      this.postAuthResumeLikeItemId = id;
    });
    await AsyncStorage.setItem(STORAGE_KEYS.postAuthResumeLikeItemId, id);
  }

  consumePostAuthResumeForLikeItem(): string | null {
    const id = this.postAuthResumeLikeItemId?.trim() || null;
    runInAction(() => {
      this.postAuthResumeLikeItemId = null;
    });
    void AsyncStorage.removeItem(STORAGE_KEYS.postAuthResumeLikeItemId);
    return id;
  }

  async setPostAuthResumeForFollowBusiness(businessId: string): Promise<void> {
    const id = businessId.trim();
    if (!id) return;
    runInAction(() => {
      this.postAuthResumeFollowBusinessId = id;
    });
    await AsyncStorage.setItem(STORAGE_KEYS.postAuthResumeFollowBusinessId, id);
  }

  consumePostAuthResumeForFollowBusiness(): string | null {
    const id = this.postAuthResumeFollowBusinessId?.trim() || null;
    runInAction(() => {
      this.postAuthResumeFollowBusinessId = null;
    });
    void AsyncStorage.removeItem(STORAGE_KEYS.postAuthResumeFollowBusinessId);
    return id;
  }

  private async loadPostAuthResumeFromStorage(): Promise<void> {
    try {
      const [rawItem, rawQty, rawDetail, rawCart, rawLike, rawFollow] = await Promise.all([
        AsyncStorage.getItem(STORAGE_KEYS.postAuthResumeInventoryItemId),
        AsyncStorage.getItem(STORAGE_KEYS.postAuthResumeOrderQuantity),
        AsyncStorage.getItem(STORAGE_KEYS.postAuthResumeInventoryDetailId),
        AsyncStorage.getItem(STORAGE_KEYS.postAuthResumeCartCheckout),
        AsyncStorage.getItem(STORAGE_KEYS.postAuthResumeLikeItemId),
        AsyncStorage.getItem(STORAGE_KEYS.postAuthResumeFollowBusinessId),
      ]);
      const cart = rawCart === '1';
      const id = rawItem?.trim() || null;
      const detailId = rawDetail?.trim() || null;
      const likeId = rawLike?.trim() || null;
      const followId = rawFollow?.trim() || null;
      runInAction(() => {
        if (cart) {
          this.postAuthResumeCartCheckout = true;
          this.postAuthResumeInventoryItemId = null;
          this.postAuthResumeOrderQuantity = null;
          this.postAuthResumeInventoryDetailId = null;
        } else if (detailId) {
          this.postAuthResumeInventoryDetailId = detailId;
          this.postAuthResumeInventoryItemId = null;
          this.postAuthResumeOrderQuantity = null;
          this.postAuthResumeCartCheckout = false;
        } else if (id) {
          this.postAuthResumeInventoryItemId = id;
          this.postAuthResumeOrderQuantity = storedOrderQuantity(rawQty);
          this.postAuthResumeInventoryDetailId = null;
          this.postAuthResumeCartCheckout = false;
        }
        this.postAuthResumeLikeItemId = likeId;
        this.postAuthResumeFollowBusinessId = followId;
      });
    } catch {
      /* ignore */
    }
  }

  async reloadPostAuthResumeFromStorage(): Promise<void> {
    await this.loadPostAuthResumeFromStorage();
  }

  mapAuth0UserToUser(user: Auth0User): User {
    const email = user.email?.trim() ?? '';
    const phoneNumber = user.phone_number?.trim() || undefined;
    return {
      id: user.sub,
      email,
      phoneNumber,
      firstName: user.given_name,
      lastName: user.family_name,
      role: 'agent',
      email_verified: user.email_verified,
      picture: user.picture,
    };
  }

  private async queuePendingBusinessDraft(userId: string, login: PendingBusinessLogin): Promise<void> {
    try {
      const { preparePendingBusinessDraft } = await import('../services/pendingBusinessDraftService');
      await preparePendingBusinessDraft(
        userId,
        login,
        () => this.isAuthenticated && this.user?.id === userId
      );
    } catch {
      // A local draft error must not fail an otherwise successful sign-in.
    }
  }

  private async finalizeSuccessfulLogin(
    user: User,
    tokens: AuthTokens,
    draftLogin: PendingBusinessLogin = { kind: 'manual' },
    social = false,
    socialOnboarding?: Omit<SocialSignupState, 'userId'>
  ): Promise<void> {
    setPendingBusinessDraft(null);
    runInAction(() => {
      this.setSocialSignupOnboarding(
        socialOnboarding ? { ...socialOnboarding, userId: user.id } : null
      );
      this.user = user;
      this.tokens = tokens;
      this.isAuthenticated = true;
      this.isLoading = false;
    });

    // Rotate assistant thread on sign-in (auth state change)
    this.rootStore.assistant.rotateThread();

    await this.persistAuth();
    await this.reloadPostAuthResumeFromStorage();
    await SessionService.completeLogin({
      user,
      tokens,
      ...(social ? { social: true } : {}),
    });
    this.schedulePushTokenRegistration();
    this.flushPendingLike();
    this.flushPendingFollow();
    await this.queuePendingBusinessDraft(user.id, draftLogin);
  }

  private flushPendingLike(): void {
    const likeItemId = this.postAuthResumeLikeItemId?.trim();
    if (!likeItemId) return;
    void import('../services/itemLikesApi').then(({ setItemLike }) => {
      void setItemLike(likeItemId, true)
        .then(() => {
          this.consumePostAuthResumeForLikeItem();
        })
        .catch(() => {
          // Keep pending id for a later successful session resume.
        });
    });
  }

  private flushPendingFollow(): void {
    const businessId = this.postAuthResumeFollowBusinessId?.trim();
    if (!businessId) return;
    void import('../services/businessFollowsApi').then(({ setBusinessFollow }) => {
      void setBusinessFollow(businessId, true)
        .then(() => {
          this.consumePostAuthResumeForFollowBusiness();
        })
        .catch(() => {
          // Keep pending id for a later successful session resume.
        });
    });
  }

  async establishSession(user: User, tokens: AuthTokens): Promise<void> {
    const wasAuthenticated = this.isAuthenticated;
    setPendingBusinessDraft(null);
    runInAction(() => this.setSocialSignupOnboarding(null));
    runInAction(() => {
      this.user = user;
      this.tokens = tokens;
      this.isAuthenticated = true;
      this.error = null;
    });
    // Rotate assistant thread on sign-in (auth state change)
    this.rootStore.assistant.rotateThread();
    await Auth0DirectService.syncSessionUserAndAccessToken({
      accessToken: tokens.accessToken,
      expiresAt: tokens.expiresAt,
      user: {
        sub: user.id,
        email: user.email,
        phone_number: user.phoneNumber,
        given_name: user.firstName,
        family_name: user.lastName,
        picture: user.picture,
        email_verified: user.email_verified,
      },
    });
    await this.persistAuth();
    this.flushPendingLike();
    this.flushPendingFollow();
    if (!wasAuthenticated) {
      await this.queuePendingBusinessDraft(user.id, { kind: 'manual' });
    }
  }

  async clearSessionOnly(): Promise<void> {
    consumeSocialAddPhonePrompt();
    finishSocialAddPhonePrompt();
    setPendingBusinessDraft(null);
    runInAction(() => this.setSocialSignupOnboarding(null));
    clearDashboardDataCache();
    invalidateLocationsCache();
    clearFailedDeliveryReturnCache();
    runInAction(() => {
      this.user = null;
      this.tokens = null;
      this.localProfilePhotoUri = null;
      this.isAuthenticated = false;
      this.isLoading = false;
      this.error = null;
      this.postAuthResumeInventoryItemId = null;
      this.postAuthResumeOrderQuantity = null;
      this.postAuthResumeInventoryDetailId = null;
      this.postAuthResumeCartCheckout = false;
      this.postAuthResumeLikeItemId = null;
      this.postAuthResumeFollowBusinessId = null;
      this.signupWelcomePending = false;
      this.signupWelcomePersona = null;
        this.signupCreditsPending = false;
      this.postSignupCreditShop = null;
      this.biometricPromptPending = false;
    });
    await StorageService.remove(APP_STORAGE_KEYS.pendingSignupWelcome);
    await StorageService.remove(APP_STORAGE_KEYS.pendingSignupCredits);
    await this.clearPersistedAuth();
  }

  async loginWithCredentials(email: string, password: string): Promise<boolean> {
    runInAction(() => {
      this.isLoading = true;
      this.error = null;
    });

    try {
      const result = await Auth0DirectService.loginWithCredentials(email, password);

      if (result.type === 'success' && result.user && result.tokens) {
        const user = this.mapAuth0UserToUser(result.user);
        const tokens: AuthTokens = {
          accessToken: result.tokens.access_token,
          refreshToken: result.tokens.refresh_token,
          expiresAt: Date.now() + result.tokens.expires_in * 1000,
        };
        await this.finalizeSuccessfulLogin(user, tokens);
        return true;
      }

      runInAction(() => {
        this.error = result.type === 'error' ? result.error : "Authentication error";
        this.isLoading = false;
      });
      return false;
    } catch (e) {
      runInAction(() => {
        this.error = e instanceof Error ? e.message : 'Connection error';
        this.isLoading = false;
      });
      return false;
    }
  }

  async requestPasswordlessSms(
    e164: string,
    channel?: 'email' | 'sms'
  ): Promise<boolean> {
    runInAction(() => {
      this.isLoading = true;
      this.error = null;
    });

    try {
      const result = await startLoginOtpSms(e164, channel);
      if (result.ok) {
        runInAction(() => {
          this.isLoading = false;
          this.otpResendAvailableAt = result.result?.resendAvailableAt ?? null;
        });
        return true;
      }
      runInAction(() => {
        this.error = result.error;
        this.isLoading = false;
      });
      return false;
    } catch (e) {
      runInAction(() => {
        this.error = e instanceof Error ? e.message : 'Connection error';
        this.isLoading = false;
      });
      return false;
    }
  }

  async requestPasswordlessEmailOtp(
    email: string,
    channel?: 'email' | 'sms'
  ): Promise<boolean> {
    runInAction(() => {
      this.isLoading = true;
      this.error = null;
    });

    try {
      const result = await startLoginOtpEmail(email, channel);
      if (result.ok) {
        runInAction(() => {
          this.isLoading = false;
          this.otpResendAvailableAt = result.result?.resendAvailableAt ?? null;
        });
        return true;
      }
      runInAction(() => {
        this.error = result.error;
        this.isLoading = false;
      });
      return false;
    } catch (e) {
      runInAction(() => {
        this.error = e instanceof Error ? e.message : 'Connection error';
        this.isLoading = false;
      });
      return false;
    }
  }


  async applySocialSessionTokens(input: {
    accessToken: string;
    refreshToken?: string;
    idToken?: string;
    expiresIn: number;
    user: Record<string, unknown>;
    pendingDraftId?: string;
    pendingBusinessName?: string;
    fromLogin?: boolean;
    isNewAccount?: boolean;
    needsBusinessOnboarding?: boolean;
    welcomeBack?: boolean;
    socialOnboarding?: Omit<SocialSignupState, 'userId'>;
  }): Promise<boolean> {
    const raw = input.user ?? {};
    let sub =
      decodeTokenSubject(input.accessToken) ??
      decodeTokenSubject(input.idToken) ??
      (typeof raw.sub === 'string' && raw.sub.trim() ? raw.sub.trim() : undefined);
    if (!sub && input.accessToken) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const info = await Promise.race([
          Auth0DirectService.getUserInfo(input.accessToken),
          new Promise<null>((resolve) => {
            timer = setTimeout(() => resolve(null), 10000);
          }),
        ]);
        sub = info?.sub?.trim() || undefined;
      } catch {
        sub = undefined;
      } finally {
        if (timer) clearTimeout(timer);
      }
    }
    if (!sub || !input.accessToken) {
      throw new Error('Unable to start your session. Please sign in again.');
    }

    const profile = socialSessionUser(raw, sub);
    const user = this.mapAuth0UserToUser(profile);
    const tokens: AuthTokens = {
      accessToken: input.accessToken,
      refreshToken: input.refreshToken,
      expiresAt: Date.now() + (input.expiresIn || 86400) * 1000,
    };

    // Navigation starts loading the persona as soon as isAuthenticated becomes true.
    // Persist everything that the API client and the persona token refresh need first.
    if (input.refreshToken) {
      await SessionService.persistRefreshTokenForAccount(user.id, input.refreshToken);
    } else {
      const key = await SavedAccountService.buildSecureStoreKeyForAccount(user.id);
      await Auth0DirectService.setActiveRefreshTokenKey(key);
      await SavedAccountService.setActiveRefreshTokenKey(key);
    }
    await Auth0DirectService.markSocialIssuingClient();
    await Auth0DirectService.syncSessionUserAndAccessToken({
      accessToken: tokens.accessToken,
      expiresAt: tokens.expiresAt,
      user: profile,
    });

    if (input.needsBusinessOnboarding) {
      runInAction(() => {
        this.businessOnboardingPending = true;
      });
    } else if (input.welcomeBack) {
      runInAction(() => {
        this.welcomeBackNotice = true;
      });
    }

    await this.finalizeSuccessfulLogin(
      user,
      tokens,
      input.isNewAccount && !input.needsBusinessOnboarding
        ? { kind: 'new_signup' }
        : {
            kind: 'social',
            pendingDraftId: input.pendingDraftId,
            pendingBusinessName: input.pendingBusinessName,
            fromLogin: input.fromLogin,
            isNewAccount: input.isNewAccount,
          },
      true,
      input.socialOnboarding
    );
    return true;
  }

  async loginWithPasswordlessOtp(
    e164: string,
    otp: string,
    channel?: 'email' | 'sms'
  ): Promise<boolean> {
    runInAction(() => {
      this.isLoading = true;
      this.error = null;
    });

    try {
      const result = await verifyLoginOtpSms(e164, otp, channel);

      if (result.type === 'success' && result.user && result.tokens) {
        const user = this.mapAuth0UserToUser(result.user);
        const tokens: AuthTokens = {
          accessToken: result.tokens.access_token,
          refreshToken: result.tokens.refresh_token,
          expiresAt: Date.now() + result.tokens.expires_in * 1000,
        };
        await this.finalizeSuccessfulLogin(user, tokens);
        return true;
      }

      runInAction(() => {
        this.error = result.type === 'error' ? result.error : "Authentication error";
        this.isLoading = false;
      });
      return false;
    } catch (e) {
      runInAction(() => {
        this.error = e instanceof Error ? e.message : 'Connection error';
        this.isLoading = false;
      });
      return false;
    }
  }

  async loginWithPasswordlessEmailOtp(
    email: string,
    otp: string,
    channel?: 'email' | 'sms'
  ): Promise<boolean> {
    runInAction(() => {
      this.isLoading = true;
      this.error = null;
    });

    try {
      const result = await verifyLoginOtpEmail(email, otp, channel);

      if (result.type === 'success' && result.user && result.tokens) {
        const user = this.mapAuth0UserToUser(result.user);
        const tokens: AuthTokens = {
          accessToken: result.tokens.access_token,
          refreshToken: result.tokens.refresh_token,
          expiresAt: Date.now() + result.tokens.expires_in * 1000,
        };
        await this.finalizeSuccessfulLogin(user, tokens);
        return true;
      }

      runInAction(() => {
        this.error = result.type === 'error' ? result.error : "Authentication error";
        this.isLoading = false;
      });
      return false;
    } catch (e) {
      runInAction(() => {
        this.error = e instanceof Error ? e.message : 'Connection error';
        this.isLoading = false;
      });
      return false;
    }
  }

  async completeSignupWithOtp(
    attemptId: string,
    otp: string
  ): Promise<{ ok: boolean }> {
    runInAction(() => {
      this.isLoading = true;
      this.error = null;
    });

    try {
      const result = await verifySignupOtp(attemptId, otp);
      if (result.type === 'success' && result.user && result.tokens) {
        const user = this.mapAuth0UserToUser(result.user);
        const tokens: AuthTokens = {
          accessToken: result.tokens.access_token,
          refreshToken: result.tokens.refresh_token,
          expiresAt: Date.now() + result.tokens.expires_in * 1000,
        };
        await this.finalizeSuccessfulLogin(user, tokens, { kind: 'new_signup' });
        return { ok: true };
      }

      runInAction(() => {
        this.error =
          result.type === 'error' ? result.error : "Authentication error";
        this.isLoading = false;
      });
      return { ok: false };
    } catch (e) {
      runInAction(() => {
        this.error = e instanceof Error ? e.message : 'Connection error';
        this.isLoading = false;
      });
      return { ok: false };
    }
  }

  async signupWithCredentials(signupData: SignupData): Promise<boolean> {
    runInAction(() => {
      this.isLoading = true;
      this.error = null;
    });

    try {
      const result = await Auth0DirectService.signupWithCredentials(signupData);

      if (result.type === 'success' && result.user) {
        runInAction(() => {
          this.isLoading = false;
          this.error = null;
        });
        return true;
      }

      runInAction(() => {
        this.error = result.type === 'error' ? result.error : "Erreur d'inscription";
        this.isLoading = false;
      });
      return false;
    } catch (e) {
      runInAction(() => {
        this.error = e instanceof Error ? e.message : "Erreur d'inscription";
        this.isLoading = false;
      });
      return false;
    }
  }

  async logout(mode: 'keep' | 'remove' = 'remove'): Promise<void> {
    runInAction(() => {
      this.isLoading = true;
    });
    try {
      await SessionService.logout(mode);
    } finally {
      runInAction(() => {
        this.isLoading = false;
      });
    }
  }

  /** Photo à afficher : locale si définie, sinon picture Auth0. */
  get displayProfilePhotoUri(): string | null {
    return this.localProfilePhotoUri ?? this.user?.picture ?? null;
  }

  async setLocalProfilePhoto(uri: string | null): Promise<void> {
    runInAction(() => {
      this.localProfilePhotoUri = uri;
    });
    if (uri !== null) {
      await AsyncStorage.setItem(STORAGE_KEYS.profilePhotoUri, uri);
    } else {
      await AsyncStorage.removeItem(STORAGE_KEYS.profilePhotoUri);
    }
  }

  get isTokenValid(): boolean {
    if (!this.tokens) return false;
    const buffer = 5 * 60 * 1000;
    return Date.now() < this.tokens.expiresAt - buffer;
  }

  async refreshToken(): Promise<boolean> {
    const result = await Auth0DirectService.refreshAccessTokenDetailed();
    if (!result.ok) {
      // A dead/revoked refresh token (`invalid_grant`) or no refresh token
      // at all (`no_refresh_token`) means the session can never recover on
      // its own — only a network error is worth staying "logged in" for,
      // since a later retry might succeed once connectivity is back.
      // Keep the saved-account row and prompt for a fresh sign-in.
      if (result.reason === 'invalid_grant' || result.reason === 'no_refresh_token') {
        await SessionService.clearDeadRefreshTokenForActiveAccount();
        await this.logout('keep');
        runInAction(() => {
          this.error = 'savedAccounts.errors.signInRequired';
        });
      }
      return false;
    }

    const tokens: AuthTokens = {
      accessToken: result.tokens.access_token,
      // Auth0DirectService.saveTokens already preserves the previous refresh
      // token when the response omits one; mirror the same fallback here so
      // the in-memory store doesn't lose it either.
      refreshToken: result.tokens.refresh_token ?? this.tokens?.refreshToken,
      expiresAt: Date.now() + result.tokens.expires_in * 1000,
    };
    runInAction(() => {
      this.tokens = tokens;
    });
    await this.persistAuth();
    return true;
  }

  async getAccessToken(): Promise<string | null> {
    if (!this.isAuthenticated || !this.tokens) return null;
    if (!this.isTokenValid) {
      const ok = await this.refreshToken();
      if (!ok) return this.tokens?.accessToken ?? null;
    }
    return this.tokens?.accessToken ?? null;
  }

  private async persistAuth(): Promise<void> {
    if (!this.user || !this.tokens) return;
    const { accessToken, expiresAt } = this.tokens;
    await Promise.all([
      AsyncStorage.setItem(STORAGE_KEYS.user, JSON.stringify(this.user)),
      AsyncStorage.setItem(
        STORAGE_KEYS.tokens,
        JSON.stringify({ accessToken, expiresAt })
      ),
      AsyncStorage.setItem(STORAGE_KEYS.isAuthenticated, 'true'),
    ]);
  }

  private async clearPersistedAuth(): Promise<void> {
    await Promise.all([
      AsyncStorage.removeItem(STORAGE_KEYS.user),
      AsyncStorage.removeItem(STORAGE_KEYS.tokens),
      AsyncStorage.removeItem(STORAGE_KEYS.isAuthenticated),
      AsyncStorage.removeItem(STORAGE_KEYS.profilePhotoUri),
      AsyncStorage.removeItem(STORAGE_KEYS.postAuthResumeInventoryItemId),
      AsyncStorage.removeItem(STORAGE_KEYS.postAuthResumeOrderQuantity),
      AsyncStorage.removeItem(STORAGE_KEYS.postAuthResumeInventoryDetailId),
      AsyncStorage.removeItem(STORAGE_KEYS.postAuthResumeCartCheckout),
      AsyncStorage.removeItem(STORAGE_KEYS.postAuthResumeLikeItemId),
      AsyncStorage.removeItem(STORAGE_KEYS.postAuthResumeFollowBusinessId),
    ]);
  }

  async hydrate(): Promise<void> {
    await this.loadPostAuthResumeFromStorage();
    await Auth0DirectService.hydrateActiveRefreshTokenKey();
    // Cleanup: remove old pendingSignupUserId key from pre-attempt rename (one-time migration).
    void AsyncStorage.removeItem('@RendasuaAgent:pendingSignupUserId').catch(() => {
      /* ignore */
    });
    try {
      const pendingWelcome = await StorageService.getObject<{
        pending?: boolean;
        persona?: AuthStore['signupWelcomePersona'];
        launchPromo?: AuthStore['signupLaunchPromo'];
      }>(APP_STORAGE_KEYS.pendingSignupWelcome);
      if (pendingWelcome) {
        runInAction(() => {
          this.signupWelcomePending = Boolean(pendingWelcome.pending);
          this.signupWelcomePersona = pendingWelcome.persona ?? null;
          this.signupLaunchPromo = pendingWelcome.launchPromo ?? null;
        });
      }
      const pendingCredits = await StorageService.getObject<{
        pending?: boolean;
      }>(APP_STORAGE_KEYS.pendingSignupCredits);
      if (pendingCredits) {
        runInAction(() => {
          this.signupCreditsPending = Boolean(pendingCredits.pending);
        });
      }

      const [userData, tokensData, isAuth, activeAccountId] = await Promise.all([
        AsyncStorage.getItem(STORAGE_KEYS.user),
        AsyncStorage.getItem(STORAGE_KEYS.tokens),
        AsyncStorage.getItem(STORAGE_KEYS.isAuthenticated),
        SavedAccountService.getActiveSavedAccountId(),
      ]);

      if (activeAccountId) {
        runInAction(() => {
          this.activeSavedAccountId = activeAccountId;
        });
      }

      if (!userData || !tokensData || isAuth !== 'true') {
        runInAction(() => {
          this.isAuthenticated = false;
          this.user = null;
          this.tokens = null;
          this.localProfilePhotoUri = null;
        });
        return;
      }

      try {
        const savedSocialSignup = await AsyncStorage.getItem(SOCIAL_SIGNUP_KEY);
        const parsed = savedSocialSignup
          ? (JSON.parse(savedSocialSignup) as SocialSignupState)
          : null;
        runInAction(() => {
          this.socialSignupOnboarding =
            parsed && parsed.userId && typeof parsed.country === 'string'
              ? parsed
              : null;
        });
      } catch {
        runInAction(() => {
          this.socialSignupOnboarding = null;
        });
      }

      const profilePhotoUri = await AsyncStorage.getItem(STORAGE_KEYS.profilePhotoUri);

      const user = JSON.parse(userData) as User;
      const parsedTokens = JSON.parse(tokensData) as AuthTokens;
      const tokens: AuthTokens = {
        accessToken: parsedTokens.accessToken,
        refreshToken: parsedTokens.refreshToken,
        expiresAt: parsedTokens.expiresAt,
      };

      if (!user?.id || !tokens?.expiresAt) {
        await this.clearPersistedAuth();
        runInAction(() => {
          this.isAuthenticated = false;
          this.user = null;
          this.tokens = null;
          this.localProfilePhotoUri = null;
        });
        return;
      }

      if (Date.now() < tokens.expiresAt) {
        runInAction(() => {
          this.user = user;
          this.tokens = tokens;
          this.isAuthenticated = true;
          this.localProfilePhotoUri = profilePhotoUri;
        });
        await SessionService.migrateExistingSessionOnHydrate();
        this.schedulePushTokenRegistration();
        this.flushPendingLike();
        this.flushPendingFollow();
        return;
      }

      // Token is expired: refresh it first before advertising isAuthenticated=true
      // so that ensureSession() never fires with a stale/expired token.
      let lateTokens: AuthTokens | null = null;
      const result = await Auth0DirectService.refreshAccessTokenOnStartup((refreshed, expiresAt) => {
        lateTokens = { accessToken: refreshed.access_token, expiresAt };
        runInAction(() => {
          if (
            this.isAuthenticated &&
            this.user?.id === user.id &&
            this.tokens?.accessToken === tokens.accessToken
          ) {
            this.tokens = {
              accessToken: refreshed.access_token,
              expiresAt,
            };
          }
        });
      });
      if (result.ok) {
        runInAction(() => {
          this.user = user;
          this.tokens = {
            accessToken: result.tokens.access_token,
            expiresAt: Date.now() + result.tokens.expires_in * 1000,
          };
          this.isAuthenticated = true;
          this.localProfilePhotoUri = profilePhotoUri;
        });
        await this.persistAuth();
        await SessionService.migrateExistingSessionOnHydrate();
      } else if (result.reason === 'invalid_grant' || result.reason === 'no_refresh_token') {
        await SessionService.clearDeadRefreshTokenForActiveAccount();
        await this.logout('keep');
        runInAction(() => {
          this.error = 'savedAccounts.errors.signInRequired';
        });
        return;
      } else {
        // Refresh failed for a transient reason; still let the app proceed with
        // the stale token so the user isn't hard-blocked (ensureSession will
        // retry the API call which may succeed if the server clock skew is small).
        runInAction(() => {
          this.user = user;
          this.tokens = tokens;
          this.isAuthenticated = true;
          this.localProfilePhotoUri = profilePhotoUri;
        });
        // A late refresh may have completed between the timeout and this fallback.
        if (lateTokens) {
          const received: AuthTokens = lateTokens;
          runInAction(() => {
            this.tokens = received;
          });
        }
        await SessionService.migrateExistingSessionOnHydrate();
      }
      this.schedulePushTokenRegistration();
      this.flushPendingLike();
      this.flushPendingFollow();
    } catch {
      await this.clearPersistedAuth();
      runInAction(() => {
        this.isAuthenticated = false;
        this.user = null;
        this.tokens = null;
        this.localProfilePhotoUri = null;
      });
    }
  }

  reset(): void {
    this.setSocialSignupOnboarding(null);
    this.isAuthenticated = false;
    this.isLoading = false;
    this.user = null;
    this.tokens = null;
    this.localProfilePhotoUri = null;
    this.error = null;
    this.postAuthResumeInventoryItemId = null;
    this.postAuthResumeOrderQuantity = null;
    this.postAuthResumeInventoryDetailId = null;
    this.postAuthResumeCartCheckout = false;
    this.postAuthResumeLikeItemId = null;
    this.postAuthResumeFollowBusinessId = null;
    this.signupWelcomePending = false;
    this.signupWelcomePersona = null;
    this.signupCreditsPending = false;
    this.postSignupCreditShop = null;
    void StorageService.remove(APP_STORAGE_KEYS.pendingSignupWelcome);
    void StorageService.remove(APP_STORAGE_KEYS.pendingSignupCredits);
    this.activeSavedAccountId = null;
    this.biometricPromptPending = false;
  }
}

