import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useSessionAuth } from '../../contexts/SessionAuthContext';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import {
  browseLaneForRootPath,
  homeLaneAccountKey,
  rememberHomeLane,
} from '../../utils/homeLaneMemory';

/** Records the browse lane whenever a lane root page (/items, /foods, /rentals, /exports) is shown. */
export default function RememberBrowseLane(): null {
  const location = useLocation();
  const { isAuthenticated } = useSessionAuth();
  const { profile } = useUserProfileContext();
  const accountKey = homeLaneAccountKey(isAuthenticated, profile?.id);

  useEffect(() => {
    const lane = browseLaneForRootPath(location.pathname);
    if (!lane) return;
    // Signed in but profile not loaded yet: wait rather than saving under `guest`.
    if (isAuthenticated && !profile?.id) return;
    rememberHomeLane(accountKey, lane);
  }, [location.pathname, accountKey, isAuthenticated, profile?.id]);

  return null;
}
