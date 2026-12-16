import React from 'react';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import type { OrderData } from '../../hooks/useOrderById';
import BusinessOrderCard from './business/BusinessOrderCard';
import ClientOrderCard from './client/ClientOrderCard';
import DeliveryOrderCard from './delivery/DeliveryOrderCard';

export interface PersonaOrderCardProps {
  order: OrderData | Record<string, unknown>;
  onActionComplete?: () => void;
  /** When set, forces business card (e.g. location delegate) */
  forcePersona?: 'business' | 'client' | 'agent';
  detailBasePath?: string;
  /** Agent only: pinned active-order look. */
  prominent?: boolean;
}

/**
 * Routes to the persona-specific order card. Prefer this over the legacy
 * shared OrderCard so each persona owns its presentation.
 */
export const PersonaOrderCard: React.FC<PersonaOrderCardProps> = ({
  order,
  onActionComplete,
  forcePersona,
  detailBasePath,
  prominent,
}) => {
  const { userType, profile, isDelegationContext } = useUserProfileContext();
  const persona =
    forcePersona ||
    (isDelegationContext ? 'business' : null) ||
    userType ||
    profile?.user_type_id ||
    'client';

  if (persona === 'business') {
    return (
      <BusinessOrderCard
        order={order}
        onActionComplete={onActionComplete}
        detailBasePath={detailBasePath}
      />
    );
  }
  if (persona === 'agent') {
    return (
      <DeliveryOrderCard order={order} onActionComplete={onActionComplete} prominent={prominent} />
    );
  }
  return <ClientOrderCard order={order} onActionComplete={onActionComplete} />;
};

export default PersonaOrderCard;
