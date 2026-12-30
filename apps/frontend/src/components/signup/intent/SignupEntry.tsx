import React, { useCallback, useMemo, useState } from 'react';
import { hasSeenBrandIntro, markBrandIntroSeen } from '../../../utils/brandIntroStorage';
import { BrandIntro } from '../../brandIntro/BrandIntro';
import type { BrandIntroAudience } from '../../brandIntro/brandIntroSlides';
import { useSearchParams } from 'react-router-dom';
import { loadSignupDraft } from '../wizard/useSignupDraft';
import { SignupWizard } from '../wizard/SignupWizard';
import PreSignupFlow from '../presignup/PreSignupFlow';
import {
  loadPresignup,
  intentForChoice,
  resolveDeepLink,
  savePresignup,
  type PresignupChoice,
} from '../presignup/presignupStorage';

const EMPTY: PresignupChoice = { role: 'client', activities: [], businessName: '', referralCode: '' };

/**
 * `/signup` front door: the redesigned pre-signup flow.
 * - No intent: "What would you like to do?" (Buy or rent / Sell / Deliver and earn).
 * - Sell: "What do you offer?" (multi-select), then the business name, then "Create your account".
 * - Buy or rent / Deliver and earn: straight to "Create your account".
 * - Deep links with a specific intent skip ahead with the choice preselected; `intent=business` opens the activities step.
 * - "Continue with email or phone" opens the existing signup form (`?start=details`) with the choices prefilled.
 * - The welcome slides show once per device before the chooser; their cards open the matching step.
 */
export const SignupEntry: React.FC = () => {
  const [search, setSearch] = useSearchParams();
  const intentRaw = search.get('intent');
  const deepLink = useMemo(() => resolveDeepLink(intentRaw), [intentRaw]);
  const startDetails = search.get('start') === 'details';
  const backToAccount = search.get('step') === 'account';
  const hasDraft = useMemo(() => loadSignupDraft() !== null, []);
  const stored = loadPresignup();

  const initial = useMemo((): { stage: 'role' | 'activities' | 'businessName' | 'account'; choice: PresignupChoice } => {
    if (backToAccount && stored) return { stage: 'account', choice: stored };
    if (deepLink?.kind === 'seller') {
      return { stage: 'activities', choice: { ...(stored ?? EMPTY), role: 'business' } };
    }
    if (deepLink?.kind === 'role') {
      // A link that matches the activities already chosen (for example
      // intent=business_sell after picking store + rentals) keeps the full selection.
      const keepStored =
        deepLink.role === 'business' &&
        stored?.role === 'business' &&
        stored.activities.length > 0 &&
        intentForChoice(stored) === intentForChoice({ role: 'business', activities: deepLink.activities });
      const choice: PresignupChoice = {
        ...(stored ?? EMPTY),
        role: deepLink.role,
        activities: keepStored ? stored?.activities ?? [] : deepLink.activities,
      };
      if (deepLink.role !== 'business') return { stage: 'account', choice };
      // Sellers coming from a specific link still give the business name before the account step.
      return { stage: choice.businessName.trim() ? 'account' : 'businessName', choice };
    }
    if (stored) {
      if (stored.role === 'business' && stored.activities.length === 0) return { stage: 'activities', choice: stored };
      if (stored.role === 'business' && !stored.businessName.trim()) return { stage: 'businessName', choice: stored };
      return { stage: 'account', choice: stored };
    }
    return { stage: 'role', choice: EMPTY };
  }, [deepLink, stored, backToAccount]);

  const [emailFlow, setEmailFlow] = useState(startDetails || (hasDraft && !intentRaw && !stored));
  // Welcome slides once per device, only in front of the chooser (no intent, no draft).
  const [brandIntro, setBrandIntro] = useState(
    () => !intentRaw && !hasDraft && !stored && !startDetails && !hasSeenBrandIntro()
  );

  const finishBrandIntro = useCallback(() => {
    markBrandIntroSeen();
    setBrandIntro(false);
  }, []);

  const chooseFromBrandIntro = useCallback(
    (audience: BrandIntroAudience) => {
      markBrandIntroSeen();
      setBrandIntro(false);
      const next = new URLSearchParams(search);
      next.set('intent', audience === 'business' ? 'business' : audience === 'agent' ? 'agent' : 'client');
      setSearch(next, { replace: false });
    },
    [search, setSearch]
  );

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

  if (brandIntro && !emailFlow) {
    return <BrandIntro onDone={finishBrandIntro} onSelectAudience={chooseFromBrandIntro} />;
  }

  if (emailFlow) return <SignupWizard onBackToAccount={() => {
    const next = new URLSearchParams(search);
    next.delete('start');
    next.set('step', 'account');
    setSearch(next, { replace: true });
    setEmailFlow(false);
  }} />;

  return (
    <PreSignupFlow
      key={intentRaw || 'none'}
      initialStage={initial.stage}
      initialChoice={initial.choice}
      onEmailPhone={onEmailPhone}
    />
  );
};

export default SignupEntry;
