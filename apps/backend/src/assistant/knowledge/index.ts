import { getAgentFaqKnowledge } from './agents';
import { getCompanyKnowledge } from './company';
import { getDeliveryKnowledge } from './delivery';
import { getExportsKnowledge } from './exports';
import { getMarketsKnowledge } from './markets';
import { getPaymentsKnowledge } from './payments';
import { getPickupKnowledge } from './pickup';
import { getRegistrationKnowledge } from './registration';
import { getRentalsKnowledge } from './rentals';
import { getSupportKnowledge } from './support';
import { getReelsKnowledge } from './reels';
import { getSellerFaqKnowledge } from './sellers';
import { getServicesOverviewKnowledge } from './services-overview';
import { getShoppingFoodKnowledge } from './shopping-food';
import { getWhatWeOfferKnowledge } from './what-we-offer';
import type { KnowledgeLocale, KnowledgeTopic } from './types';

export * from './types';

export function getKnowledgeSection(params: {
  topic: KnowledgeTopic;
  locale: KnowledgeLocale;
  country?: string | null;
}): string {
  switch (params.topic) {
    case 'company_locations':
      return getCompanyKnowledge(params.locale);
    case 'markets':
      return getMarketsKnowledge(params.locale);
    case 'payments':
      return getPaymentsKnowledge(params.locale, params.country);
    case 'delivery':
      return getDeliveryKnowledge(params.locale);
    case 'pickup':
      return getPickupKnowledge(params.locale);
    case 'support_contact':
      return getSupportKnowledge(params.locale);
    case 'reels':
      return getReelsKnowledge(params.locale);
    case 'what_we_offer':
      return getWhatWeOfferKnowledge(params.locale);
    case 'seller_faq':
      return getSellerFaqKnowledge(params.locale);
    case 'registration':
      return getRegistrationKnowledge(params.locale);
    case 'services_overview':
      return getServicesOverviewKnowledge(params.locale);
    case 'exports':
      return getExportsKnowledge(params.locale);
    case 'agent_faq':
      return getAgentFaqKnowledge(params.locale);
    case 'rentals':
      return getRentalsKnowledge(params.locale);
    case 'shopping_food':
      return getShoppingFoodKnowledge(params.locale);
    default:
      return '';
  }
}
