import type { SvgIconComponent } from '@mui/icons-material';
import KeyOutlined from '@mui/icons-material/VpnKeyOutlined';
import ShoppingBagOutlined from '@mui/icons-material/ShoppingBagOutlined';
import RestaurantOutlined from '@mui/icons-material/RestaurantOutlined';
import StorefrontOutlined from '@mui/icons-material/StorefrontOutlined';
import TwoWheeler from '@mui/icons-material/TwoWheeler';
import type { RoleIntroTrack } from '../../roleIntro/roleIntroSlides';
import type { RoleIntroPersona } from '../../../utils/roleIntroStorage';
import type { SignupIntent } from '../wizard/types';

/**
 * The pre-signup "What would you like to do today?" choice.
 *
 * - Buy or rent → client (shoppers who want to rent items start here)
 * - Sell → business, selling items
 * - Restaurant → business, selling items, first location marked as a restaurant
 *   (`?intent=business_restaurant`)
 * - Rent out → business, renting out items (main interest `rent_items`); same as `?intent=business_rent`.
 *   Shoppers who want to rent something start from Buy: the shopper slides cover renting.
 * - Agent → agent (deliveries and referring businesses)
 */
export type SignupIntentChoice = {
  id: 'buy' | 'sell' | 'restaurant' | 'rent' | 'agent';
  /** Value of `/signup?intent=`. */
  intent: SignupIntent;
  persona: RoleIntroPersona;
  /** Which 3 intro slides to show first. */
  track: RoleIntroTrack;
  Icon: SvgIconComponent;
  titleKey: string;
  titleDefault: string;
  subtitleKey: string;
  subtitleDefault: string;
};

export const SIGNUP_INTENT_CHOICES: SignupIntentChoice[] = [
  {
    id: 'buy',
    intent: 'client',
    persona: 'client',
    track: 'client',
    Icon: ShoppingBagOutlined,
    titleKey: 'signupIntent.buy',
    titleDefault: 'Buy or rent',
    subtitleKey: 'signupIntent.buySubtitle',
    subtitleDefault: 'Shop or rent items near you',
  },
  {
    id: 'sell',
    intent: 'business_sell',
    persona: 'business',
    track: 'business',
    Icon: StorefrontOutlined,
    titleKey: 'signupIntent.sell',
    titleDefault: 'Sell',
    subtitleKey: 'signupIntent.sellSubtitle',
    subtitleDefault: 'Open your store in minutes',
  },
  {
    id: 'restaurant',
    intent: 'business_restaurant',
    persona: 'business',
    track: 'business',
    Icon: RestaurantOutlined,
    titleKey: 'signupIntent.restaurant',
    titleDefault: 'Restaurant',
    subtitleKey: 'signupIntent.restaurantSubtitle',
    subtitleDefault: 'Put your menu online',
  },
  {
    id: 'rent',
    intent: 'business_rent',
    persona: 'business',
    track: 'rent',
    Icon: KeyOutlined,
    titleKey: 'signupIntent.rent',
    titleDefault: 'Rent out',
    subtitleKey: 'signupIntent.rentSubtitle',
    subtitleDefault: 'Rent out your items',
  },
  {
    id: 'agent',
    intent: 'agent',
    persona: 'agent',
    track: 'agent',
    Icon: TwoWheeler,
    titleKey: 'signupIntent.agent',
    titleDefault: 'Agent',
    subtitleKey: 'signupIntent.agentSubtitle',
    subtitleDefault: 'Delivery and business agent',
  },
];

export function signupPathForChoice(choice: SignupIntentChoice): string {
  return `/signup?intent=${choice.intent}`;
}

export function choiceForIntent(intent: SignupIntent | null): SignupIntentChoice | null {
  if (!intent) return null;
  return SIGNUP_INTENT_CHOICES.find((c) => c.intent === intent) ?? null;
}
