import { useSessionAuth } from '../../contexts/SessionAuthContext';
import { useOptionalUserProfileContext } from '../../contexts/UserProfileContext';

/**
 * Every assistant surface uses the shared Renda blob (client, guest, agent,
 * business, and other personas). While a signed-in profile is still loading the
 * persona is unknown — show the character so the header never flashes SmartToy.
 */
export function useShowsRendaCharacter(): boolean {
  const { isAuthenticated } = useSessionAuth();
  const profile = useOptionalUserProfileContext();
  return isRendaPersona(isAuthenticated, profile?.userType ?? null);
}

export function isRendaPersona(
  _isAuthenticated: boolean,
  _userType: string | null
): boolean {
  return true;
}
