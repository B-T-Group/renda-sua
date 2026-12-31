import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { loadSignupDraft } from '../wizard/useSignupDraft';
import { SignupWizard } from '../wizard/SignupWizard';
import PreSignupFlow from '../presignup/PreSignupFlow';
import {
  intentForChoice,
  loadPresignup,
  resolveDeepLink,
  savePresignup,
  type PresignupChoice,
  type PresignupStage,
} from '../presignup/presignupStorage';

const EMPTY: PresignupChoice = {
  role: 'client',
  activities: [],
  businessName: '',
  referralCode: '',
};

export const SignupEntry: React.FC = () => {
  const [search, setSearch] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const intentRaw = search.get('intent');
  const deepLink = useMemo(() => resolveDeepLink(intentRaw), [intentRaw]);
  const startDetails = search.get('start') === 'details';
  const forceWelcome = search.get('start') === 'welcome';
  const backToAccount = search.get('step') === 'account';
  const hasLegacyDraft = useMemo(() => loadSignupDraft() !== null, []);
  const stored = loadPresignup();

  const initial = useMemo((): {
    stage: PresignupStage;
    choice: PresignupChoice;
    resumeDraft: PresignupChoice | null;
  } => {
    if (forceWelcome && !intentRaw && !backToAccount) {
      return { stage: 'role', choice: EMPTY, resumeDraft: null };
    }
    if (backToAccount && stored) {
      return { stage: 'account', choice: stored, resumeDraft: null };
    }
    if (deepLink?.kind === 'seller') {
      return {
        stage: 'activities',
        choice: { ...(stored ?? EMPTY), role: 'business' },
        resumeDraft: null,
      };
    }
    if (deepLink?.kind === 'role') {
      const keepStored =
        deepLink.role === 'business' &&
        stored?.role === 'business' &&
        stored.activities.length > 0 &&
        intentForChoice(stored) ===
          intentForChoice({ role: 'business', activities: deepLink.activities });
      const choice: PresignupChoice = {
        ...(stored ?? EMPTY),
        role: deepLink.role,
        activities: keepStored ? stored?.activities ?? [] : deepLink.activities,
      };
      if (deepLink.role === 'agent') {
        return {
          stage: choice.agentFocus ? 'account' : 'agentFocus',
          choice,
          resumeDraft: null,
        };
      }
      if (deepLink.role !== 'business') {
        return { stage: 'account', choice, resumeDraft: null };
      }
      if (!choice.businessName.trim()) {
        return { stage: 'businessName', choice, resumeDraft: null };
      }
      if (!choice.storeLocation?.street?.trim()) {
        return { stage: 'storeAddress', choice, resumeDraft: null };
      }
      return { stage: 'account', choice, resumeDraft: null };
    }
    if (stored) {
      return { stage: 'role', choice: EMPTY, resumeDraft: stored };
    }
    return { stage: 'role', choice: EMPTY, resumeDraft: null };
  }, [deepLink, stored, backToAccount, forceWelcome, intentRaw]);

  const [emailFlow, setEmailFlow] = useState(
    startDetails || (hasLegacyDraft && !intentRaw && !stored)
  );

  useEffect(() => {
    if (forceWelcome) setEmailFlow(false);
  }, [forceWelcome, location.key]);

  // Direct visits offer Log in and Browse first. In-app visits return to the previous page.
  const welcomeOrigin = useRef<{ back: boolean; login: boolean } | null>(null);
  const loginState = location.state as { welcomeFromLogin?: boolean; welcomeFromSignup?: boolean } | null;
  if (welcomeOrigin.current === null || loginState?.welcomeFromLogin) {
    const idx = typeof window !== 'undefined' ? window.history.state?.idx : undefined;
    const inApp = location.key !== 'default' || (typeof idx === 'number' && idx > 0);
    welcomeOrigin.current = {
      back: inApp || Boolean(loginState?.welcomeFromLogin),
      login: Boolean(loginState?.welcomeFromSignup),
    };
  }

  const returnToWelcome = useCallback(() => {
    if (!search.get('intent') && !search.get('step')) return;
    const next = new URLSearchParams(search);
    next.delete('intent');
    next.delete('step');
    setSearch(next, { replace: true });
  }, [search, setSearch]);

  const onEmailPhone = useCallback(
    (choice: PresignupChoice) => {
      savePresignup(choice);
      const next = new URLSearchParams(search);
      next.set('start', 'details');
      next.set('intent', intentForChoice(choice));
      setSearch(next, { replace: false });
      setEmailFlow(true);
    },
    [search, setSearch]
  );

  if (emailFlow) {
    return (
      <SignupWizard
        onBackToAccount={() => {
          const next = new URLSearchParams(search);
          next.delete('start');
          next.set('step', 'account');
          setSearch(next, { replace: true });
          setEmailFlow(false);
        }}
      />
    );
  }

  return (
    <PreSignupFlow
      key={(intentRaw || 'none') + (forceWelcome ? ':welcome:' + location.key : '')}
      initialStage={initial.stage}
      initialChoice={initial.choice}
      resumeDraft={initial.resumeDraft}
      onEmailPhone={onEmailPhone}
      onReturnToWelcome={returnToWelcome}
      onSkip={() => navigate('/items')}
      onWelcomeBack={welcomeOrigin.current.back ? () => navigate(-1) : undefined}
      welcomeBackToLogin={welcomeOrigin.current.login}
    />
  );
};

export default SignupEntry;
