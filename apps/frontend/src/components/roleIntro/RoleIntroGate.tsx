import { useCallback, useEffect, useState } from 'react';
import {
  markRoleIntroSeen,
  pendingRoleIntro,
  type RoleIntroPersona,
} from '../../utils/roleIntroStorage';
import { RoleIntroDialog } from './RoleIntroDialog';

/** Shows the role intro once, for a brand-new account, after sign-in lands in the app. */
export function RoleIntroGate({ isAuthenticated }: { isAuthenticated: boolean }) {
  const [persona, setPersona] = useState<RoleIntroPersona | null>(null);

  useEffect(() => {
    setPersona(isAuthenticated ? pendingRoleIntro() : null);
  }, [isAuthenticated]);

  const handleDone = useCallback(() => {
    if (persona) markRoleIntroSeen(persona);
    setPersona(null);
  }, [persona]);

  if (!persona) return null;
  return <RoleIntroDialog open persona={persona} onDone={handleDone} />;
}

export default RoleIntroGate;
