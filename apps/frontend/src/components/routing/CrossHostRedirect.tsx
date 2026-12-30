import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { crossHostRedirectUrl } from '../../utils/siteHosts';

/**
 * Keeps each host to its own pages after client-side navigation: app routes
 * opened on the marketing host move to the app host (same path, query and
 * hash), and marketing pages opened on the app host move to the marketing
 * host. The first load is handled before React mounts (main.tsx).
 */
const CrossHostRedirect: React.FC = () => {
  const location = useLocation();
  useEffect(() => {
    const target = crossHostRedirectUrl({
      hostname: window.location.hostname,
      pathname: location.pathname,
      search: location.search,
      hash: location.hash || window.location.hash,
    });
    if (target) window.location.replace(target);
  }, [location.pathname, location.search, location.hash]);
  return null;
};

export default CrossHostRedirect;
