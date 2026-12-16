import React from 'react';
import { Navigate } from 'react-router-dom';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import OrdersPage from '../pages/OrdersPage';
import AgentOrdersHubPage from '../pages/AgentOrdersHubPage';

const SmartOrders: React.FC = () => {
  const { isDelegationContext, profile } = useUserProfileContext();
  if (isDelegationContext) {
    return <Navigate to="/delegate/orders" replace />;
  }
  // Agents get one Orders screen: active, available to claim, history.
  if (profile?.user_type_id === 'agent') {
    return <AgentOrdersHubPage />;
  }
  return <OrdersPage />;
};

export default SmartOrders;
