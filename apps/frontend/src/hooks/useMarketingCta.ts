import { useTranslation } from 'react-i18next';
import { useOptionalSessionAuth } from '../contexts/SessionAuthContext';
import { useOptionalUserProfileContext } from '../contexts/UserProfileContext';
import { APP_HOME_ENTRY, getPersonaHomePath } from '../utils/marketingRoutes';

export interface MarketingCta {
  to: string;
  label: string;
}

export function useMarketingCta() {
  const { t } = useTranslation();
  const session = useOptionalSessionAuth();
  const profile = useOptionalUserProfileContext();
  const isAuthenticated = Boolean(session?.isAuthenticated);

  const dashboard: MarketingCta = {
    to: APP_HOME_ENTRY,
    label: t('marketingAccount.goToDashboard', 'Go to my dashboard'),
  };

  if (!isAuthenticated) {
    return { isAuthenticated, dashboard: null, business: null, agent: null };
  }

  if (!profile || profile.loading) {
    return {
      isAuthenticated,
      dashboard,
      business: dashboard,
      agent: dashboard,
    };
  }

  dashboard.to = getPersonaHomePath(profile);

  if (dashboard.to === '/complete-profile') {
    dashboard.label = t(
      'marketingAccount.completeProfile',
      'Complete my profile'
    );
    return {
      isAuthenticated,
      dashboard,
      business: dashboard,
      agent: dashboard,
    };
  }
  if (dashboard.to === '/select-persona') {
    dashboard.label = t('marketingAccount.chooseAccount', 'Choose my account');
  } else if (!profile.isDelegationContext && profile.userType === 'client') {
    dashboard.label = t(
      'marketingAccount.goToMarketplace',
      'Go to the marketplace'
    );
  } else if (!profile.isDelegationContext && profile.userType === 'agent') {
    dashboard.label = t(
      'marketingAccount.goToAgentDashboard',
      'Go to my agent dashboard'
    );
  }

  const roleCta = (role: 'business' | 'agent'): MarketingCta => {
    if (profile.isDelegationContext) return dashboard;
    const hasRole =
      profile.userType === role || (profile.personas ?? []).includes(role);
    if (hasRole) {
      if (profile.userType === role) return dashboard;
      if (dashboard.to === '/select-persona') return dashboard;
      return {
        to: '/select-persona?choose=1',
        label: t('marketingAccount.chooseAccount', 'Choose my account'),
      };
    }
    return role === 'business'
      ? {
          to: '/profile?addPersona=business',
          label: t(
            'marketingAccount.openBusiness',
            'Open a store with my account'
          ),
        }
      : {
          to: '/profile?addPersona=agent',
          label: t('marketingAccount.becomeAgent', 'Become a delivery agent'),
        };
  };

  return {
    isAuthenticated,
    dashboard,
    business: roleCta('business'),
    agent: roleCta('agent'),
  };
}
