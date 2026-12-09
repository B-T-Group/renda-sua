import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import LoadingPage from '../common/LoadingPage';
import {
  homeLaneAccountKey,
  rememberedHomeLanePath,
} from '../../utils/homeLaneMemory';
import AgentDashboard from '../pages/AgentDashboard';
import BusinessDashboard from '../pages/BusinessDashboard';

const SmartDashboard: React.FC = () => {
  const location = useLocation();
  const { loading, userType, isDelegationContext, profile } = useUserProfileContext();
  // Client Home: the lane this account last browsed (Shop when nothing is saved).
  const clientHomePath = rememberedHomeLanePath(homeLaneAccountKey(true, profile?.id));
  if (loading) {
    return (
      <LoadingPage
        message="Loading Dashboard"
        subtitle="Determining your dashboard based on your account type"
        showProgress={true}
      />
    );
  }

  if (isDelegationContext) {
    return <Navigate to="/delegate/orders" replace />;
  }

  switch (userType) {
    case 'agent':
      return <AgentDashboard />;
    case 'business':
      return <BusinessDashboard />;
    case 'client':
      return (
        <Navigate
          to={{ pathname: clientHomePath, search: location.search }}
          replace
        />
      );
    default:
      return <AgentDashboard />;
  }
};

export default SmartDashboard;
