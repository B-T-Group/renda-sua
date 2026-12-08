import React from 'react';
import type { RoleIntroSlide } from '@/constants/roleIntro';
import { MapMoment } from './MapMoment';
import {
  AgentGrowMoment,
  AgentJobMoment,
  AgentReferMoment,
  BusinessChannelsMoment,
  BusinessPaidMoment,
  ClientNearbyMoment,
  ClientPayMoment,
  RentAcceptMoment,
  RentHandoverMoment,
  RentListMoment,
} from './RoleMoments';

type Props = {
  slide: RoleIntroSlide;
  active: boolean;
  reduced: boolean;
  name: string;
  city: string;
  /** Width available for the illustration. */
  width: number;
};

/** The live moment for one role slide (top, blue half). Sample data only. */
export function RoleMoment({ slide, active, reduced, name, city, width }: Props) {
  const p = { active, reduced, name, city, chips: slide.chips };
  switch (slide.id) {
    case 'business.channels':
      return <BusinessChannelsMoment {...p} />;
    case 'business.fulfil':
      return <MapMoment {...p} width={width} modes={['delivery', 'pickup', 'eatIn']} />;
    case 'business.pay':
      return <BusinessPaidMoment {...p} />;
    case 'rent.list':
      return <RentListMoment {...p} />;
    case 'rent.accept':
      return <RentAcceptMoment {...p} />;
    case 'rent.handover':
      return <RentHandoverMoment {...p} width={width} />;
    case 'client.discover':
      return <ClientNearbyMoment {...p} width={width} />;
    case 'client.receive':
      return <MapMoment {...p} width={width} modes={['delivery', 'pickup']} />;
    case 'client.pay':
      return <ClientPayMoment {...p} />;
    case 'agent.deliver':
      return <AgentJobMoment {...p} />;
    case 'agent.refer':
      return <AgentReferMoment {...p} />;
    case 'agent.grow':
      return <AgentGrowMoment {...p} />;
    default:
      return null;
  }
}
