import React from 'react';
import { useFailedDeliveryReturn } from '../../../hooks/useFailedDeliveryReturn';
import { orderMayHaveReturn } from '../../../utils/failedDeliveryReturn';
import AgentReturnCard from './AgentReturnCard';

interface AgentReturnSectionProps {
  order: React.ComponentProps<typeof AgentReturnCard>['order'] & {
    current_status: string;
  };
}

/** Asks for the return only on a failed order, then shows the agent's card. */
const AgentReturnSection: React.FC<AgentReturnSectionProps> = ({ order }) => {
  const { value } = useFailedDeliveryReturn(
    order.id,
    orderMayHaveReturn(order.current_status)
  );
  return value ? <AgentReturnCard order={order} ret={value} /> : null;
};

export default AgentReturnSection;
