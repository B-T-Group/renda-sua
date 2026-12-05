import { Button } from '@mui/material';
import React, { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { hasSeenRoleIntro, markRoleIntroSeen } from '../../../utils/roleIntroStorage';
import { hasSeenBrandIntro, markBrandIntroSeen } from '../../../utils/brandIntroStorage';
import { BrandIntro } from '../../brandIntro/BrandIntro';
import LoginMethodDialog from '../../auth/LoginMethodDialog';
import { RoleIntroDialog } from '../../roleIntro/RoleIntroDialog';
import { loadSignupDraft } from '../wizard/useSignupDraft';
import { parseSignupIntent } from '../wizard/types';
import { SignupWizard } from '../wizard/SignupWizard';
import { SignupIntentChooser } from './SignupIntentChooser';
import {
  choiceForIntent,
  signupPathForChoice,
  type SignupIntentChoice,
} from './signupIntentChoices';

/**
 * `/signup` front door.
 * - No `?intent=` and no draft: show the brand intro once per device, then ask "What would you like to do today?", then that role's
 *   3 slides, then the wizard with the role preselected.
 * - Links that already carry an intent (landing pages) skip the chooser (the role is known)
 *   but still show that role's 3 slides once per role per device, then the wizard.
 * - People resuming a draft with no intent go straight to the wizard.
 */
export const SignupEntry: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const intent = parseSignupIntent(search.get('intent'));
  const intentChoice = choiceForIntent(intent);
  const hasDraft = useMemo(() => loadSignupDraft() !== null, []);
  const [intro, setIntro] = useState<SignupIntentChoice | null>(() =>
    intentChoice && !hasSeenRoleIntro(intentChoice.persona) ? intentChoice : null
  );
  // Brand intro only in front of the chooser, never in front of ?intent= role slides.
  const [brandIntro, setBrandIntro] = useState(
    () => !intent && !hasDraft && !hasSeenBrandIntro()
  );
  const [loginOpen, setLoginOpen] = useState(false);

  // Intro slides live in the same document as the site header/footer, so the page
  // can be mid-scroll when the chooser mounts. Reset so every step starts at the top.
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [brandIntro, intro, intent]);

  const startSignup = useCallback(
    (choice: SignupIntentChoice) => navigate(signupPathForChoice(choice), { replace: true }),
    [navigate]
  );

  const finishIntro = useCallback(
    (choice: SignupIntentChoice) => {
      // Seen now, so the same slides are not shown again after the account is created.
      markRoleIntroSeen(choice.persona);
      setIntro(null);
      // Already on /signup?intent=… (landing page, or the chooser just navigated here).
      if (intent) return;
      startSignup(choice);
    },
    [intent, startSignup]
  );

  const handleChoose = useCallback(
    (choice: SignupIntentChoice) => {
      if (hasSeenRoleIntro(choice.persona)) {
        startSignup(choice);
        return;
      }
      setIntro(choice);
    },
    [startSignup]
  );

  // Landing (or any visit) with ?intent=: slides first when that role has not been seen yet.
  if (intent && intro) {
    return (
      <RoleIntroDialog
        open
        persona={intro.persona}
        track={intro.track}
        onDone={() => finishIntro(intro)}
      />
    );
  }

  if (intent || hasDraft) return <SignupWizard />;

  if (brandIntro) {
    return (
      <BrandIntro
        onDone={() => {
          markBrandIntroSeen();
          setBrandIntro(false);
        }}
      />
    );
  }

  return (
    <>
      <SignupIntentChooser
        onChoose={handleChoose}
        footer={
          <Button
            color="inherit"
            onClick={() => setLoginOpen(true)}
            sx={{ textTransform: 'none', fontWeight: 600, minHeight: 44 }}
          >
            {t('signupPage.alreadyHaveAccount', 'Already have an account? Log in')}
          </Button>
        }
      />
      {intro ? (
        <RoleIntroDialog open persona={intro.persona} track={intro.track} onDone={() => finishIntro(intro)} />
      ) : null}
      <LoginMethodDialog open={loginOpen} onClose={() => setLoginOpen(false)} />
    </>
  );
};

export default SignupEntry;
