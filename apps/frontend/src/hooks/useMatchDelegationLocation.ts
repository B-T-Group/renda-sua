import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useUserProfileContext } from '../contexts/UserProfileContext';

/** Switch to the grant for `locationId` on a notification deep link. */
export function useMatchDelegationLocation() {
  const location = useLocation();
  const { delegations, activeDelegation, setActiveContext, isDelegationContext } =
    useUserProfileContext();
  const switching = useRef(false);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const locationId = params.get('locationId')?.trim();
    if (!locationId || switching.current) return;
    const match = delegations.find((grant) => grant.locationId === locationId);
    if (!match) return;
    if (isDelegationContext && activeDelegation?.id === match.id) return;
    switching.current = true;
    void setActiveContext({ kind: 'delegation', delegationId: match.id }).finally(
      () => {
        switching.current = false;
      }
    );
  }, [
    location.search,
    delegations,
    activeDelegation?.id,
    isDelegationContext,
    setActiveContext,
  ]);
}
