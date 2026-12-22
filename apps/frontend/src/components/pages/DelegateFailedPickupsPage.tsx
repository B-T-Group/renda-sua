import React from 'react';
import { Navigate } from 'react-router-dom';
import { OrdersApiPrefixProvider } from '../../contexts/OrdersApiPrefixContext';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import FailedPickupsPage from './FailedPickupsPage';

const DelegateFailedPickupsPage: React.FC = () => {
  const { isDelegationContext } = useUserProfileContext();
  if (!isDelegationContext) {
    return <Navigate to="/select-persona" replace />;
  }
  return (
    <OrdersApiPrefixProvider value="/delegate">
      <FailedPickupsPage />
    </OrdersApiPrefixProvider>
  );
};

export default DelegateFailedPickupsPage;
