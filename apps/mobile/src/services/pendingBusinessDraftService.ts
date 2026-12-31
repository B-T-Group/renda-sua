import {
  applyServerSignupDraftMobile,
  clearMobilePresignupDraft,
  loadMobilePresignupDraft,
  waitForMobilePresignupSyncs,
} from './signupDraftService';
import {
  clearPendingBusinessDraft,
  getPendingBusinessDraft,
  setPendingBusinessDraft,
  type PendingBusinessDraft,
} from '../utils/pendingBusinessDraft';

export type PendingBusinessLogin =
  | { kind: 'manual' }
  | { kind: 'new_signup' }
  | {
      kind: 'social';
      pendingDraftId?: string;
      pendingBusinessName?: string;
      /** Social sign-in from the Login screen does not send the draft id. */
      fromLogin?: boolean;
      isNewAccount?: boolean;
    };

/**
 * Called once when a user signs in. Moves the local draft into the global prompt.
 * Best effort: storage errors must never fail a successful sign-in.
 */
export async function preparePendingBusinessDraft(
  userId: string,
  login: PendingBusinessLogin,
  isCurrentUser: () => boolean = () => true
): Promise<void> {
  try {
    setPendingBusinessDraft(null);
    await waitForMobilePresignupSyncs();
    const local = await loadMobilePresignupDraft();
    await clearMobilePresignupDraft();
    if (!isCurrentUser() || login.kind === 'new_signup') return;

    let pending: PendingBusinessDraft | null = null;
    if (login.kind === 'social' && login.pendingDraftId) {
      pending = {
        draftId: login.pendingDraftId,
        name: login.pendingBusinessName || local?.businessName || '',
        userId,
      };
    } else if (
      (login.kind === 'manual' ||
        (login.kind === 'social' && login.fromLogin && !login.isNewAccount)) &&
      local?.role === 'business' &&
      local.draftId &&
      local.businessName?.trim()
    ) {
      pending = {
        draftId: local.draftId,
        name: local.businessName.trim(),
        userId,
      };
    }
    if (pending) setPendingBusinessDraft(pending);
  } catch {
    // The user is already signed in; a missing local draft should not undo that.
  }
}

export type ApplyPendingBusinessResult =
  | { status: 'applied' }
  | { status: 'already_exists'; existingName: string }
  | { status: 'failed' };

export async function applyPendingBusinessDraft(
  pending: PendingBusinessDraft
): Promise<ApplyPendingBusinessResult> {
  const active = getPendingBusinessDraft();
  if (
    !active ||
    active.draftId !== pending.draftId ||
    active.userId !== pending.userId
  ) {
    return { status: 'failed' };
  }
  const res = await applyServerSignupDraftMobile(pending.draftId);
  if (res?.success) {
    clearPendingBusinessDraft(pending.draftId);
    return { status: 'applied' };
  }
  if (res && 'code' in res && res.code === 'BUSINESS_ALREADY_EXISTS') {
    clearPendingBusinessDraft(pending.draftId);
    return {
      status: 'already_exists',
      existingName: res.existingBusiness?.name || '',
    };
  }
  return { status: 'failed' };
}

export function dismissPendingBusinessDraft(
  pending: PendingBusinessDraft
): void {
  clearPendingBusinessDraft(pending.draftId);
}
