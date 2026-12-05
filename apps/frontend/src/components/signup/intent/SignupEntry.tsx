import { Button } from '@mui/material';
import React, { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { hasSeenRoleIntro, markRoleIntroSeen } from '../../../utils/roleIntroStorage';
import LoginMethodDialog from '../../auth/LoginMethodDialog';
import { RoleIntroDialog } from '../../roleIntro/RoleIntroDialog';
import { loadSignupDraft } from '../wizard/useSignupDraft';
import { parseSignupIntent } from '../wizard/types';
import { SignupWizard } from '../wizard/SignupWizard';
import { SignupIntentChooser } from './SignupIntentChooser';
import { signupPathForChoice, type SignupIntentChoice } from './signupIntentChoices';

/**
 * `/signup` front door. With no role chosen yet (no `?intent=` and no saved draft) it asks
 * "What would you like to do today?", shows that role's 3 slides once per device, then opens
 * the signup wizard with the role preselected. Links that already carry an intent (landing
 * pages) and people resuming a draft go straight to the wizard.
 */
export const SignupEntry: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const hasIntent = parseSignupIntent(search.get('intent')) !== null;
  const hasDraft = useMemo(() => loadSignupDraft() !== null, []);
  const [intro, setIntro] = useState<SignupIntentChoice | null>(null);
  const [loginOpen, setLoginOpen] = useState(false);

  const startSignup = useCallback(
    (choice: SignupIntentChoice) => navigate(signupPathForChoice(choice), { replace: true }),
    [navigate]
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

  const handleIntroDone = useCallback(() => {
    if (!intro) return;
    // Seen now, so the same slides are not shown again after the account is created.
    markRoleIntroSeen(intro.persona);
    startSignup(intro);
  }, [intro, startSignup]);

  if (hasIntent || hasDraft) return <SignupWizard />;

  return (
    <>
      <SignupIntentChooser
        onChoose={handleChoose}
        footer={
          <Button
            color="inherit"
            onClick={() => setLoginOpen(true)}
            sx={{ textTransform: 'none', fontWeight: 600 }}
          >
            {t('signupPage.alreadyHaveAccount', 'Already have an account? Log in')}
          </Button>
        }
      />
      {intro ? (
        <RoleIntroDialog open persona={intro.persona} track={intro.track} onDone={handleIntroDone} />
      ) : null}
      <LoginMethodDialog open={loginOpen} onClose={() => setLoginOpen(false)} />
    </>
  );
};

export default SignupEntry;
