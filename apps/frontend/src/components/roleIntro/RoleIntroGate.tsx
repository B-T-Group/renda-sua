import { useCallback, useEffect, useState } from 'react';
import {
  markRoleIntroSeen,
  pendingRoleIntro,
  subscribeRoleIntro,
  type RoleIntroPersona,
} from '../../utils/roleIntroStorage';
import { RoleIntroDialog } from './RoleIntroDialog';

/** Shows the role intro once per role: after a new signup, or after an existing user adds a role. */
export function RoleIntroGate({ isAuthenticated }: { isAuthenticated: boolean }) {
  const [persona, setPersona] = useState<RoleIntroPersona | null>(null);

  useEffect(() => {
    const sync = () => setPersona(isAuthenticated ? pendingRoleIntro() : null);
    sync();
    return subscribeRoleIntro(sync);
  }, [isAuthenticated]);

  const handleDone = useCallback(() => {
    if (persona) markRoleIntroSeen(persona);
    setPersona(null);
  }, [persona]);

  if (!persona) return null;
  return <RoleIntroDialog open persona={persona} onDone={handleDone} />;
}

export default RoleIntroGate;
