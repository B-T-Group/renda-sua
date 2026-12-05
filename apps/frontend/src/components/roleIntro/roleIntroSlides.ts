import type { SvgIconComponent } from '@mui/icons-material';
import Flight from '@mui/icons-material/Flight';
import CreditCard from '@mui/icons-material/CreditCard';
import Home from '@mui/icons-material/Home';
import Key from '@mui/icons-material/Key';
import LocalShipping from '@mui/icons-material/LocalShipping';
import MobileFriendly from '@mui/icons-material/MobileFriendly';
import Paid from '@mui/icons-material/Paid';
import Payments from '@mui/icons-material/Payments';
import PersonAddAlt1 from '@mui/icons-material/PersonAddAlt1';
import PhoneAndroid from '@mui/icons-material/PhoneAndroid';
import Public from '@mui/icons-material/Public';
import AddBox from '@mui/icons-material/AddBox';
import ReceiptLong from '@mui/icons-material/ReceiptLong';
import Sell from '@mui/icons-material/Sell';
import ShoppingBag from '@mui/icons-material/ShoppingBag';
import ShoppingCart from '@mui/icons-material/ShoppingCart';
import Store from '@mui/icons-material/Store';
import Storefront from '@mui/icons-material/Storefront';
import TrendingUp from '@mui/icons-material/TrendingUp';
import TwoWheeler from '@mui/icons-material/TwoWheeler';
import WhereToVote from '@mui/icons-material/WhereToVote';
import type { RoleIntroPersona } from '../../utils/roleIntroStorage';

/** Same slides and i18n keys as mobile (apps/mobile/src/constants/roleIntro.ts). */
export type RoleIntroChip = {
  Icon: SvgIconComponent;
  key: string;
  label: string;
  accent?: boolean;
};

export type RoleIntroSlide = {
  id: string;
  Icon: SvgIconComponent;
  titleKey: string;
  title: string;
  bodyKey: string;
  body: string;
  chips: RoleIntroChip[];
};

const chip = (Icon: SvgIconComponent, key: string, label: string, accent = false): RoleIntroChip => ({
  Icon,
  key: `roleIntro.chips.${key}`,
  label,
  accent,
});

const slide = (
  persona: RoleIntroPersona,
  id: string,
  Icon: SvgIconComponent,
  title: string,
  body: string,
  chips: RoleIntroChip[]
): RoleIntroSlide => ({
  id: `${persona}.${id}`,
  Icon,
  titleKey: `roleIntro.${persona}.${id}.title`,
  title,
  bodyKey: `roleIntro.${persona}.${id}.body`,
  body,
  chips,
});

export const ROLE_INTRO_SLIDES: Record<RoleIntroPersona, RoleIntroSlide[]> = {
  agent: [
    slide('agent', 'deliver', TwoWheeler, 'Earn on every delivery',
      'Pick the orders near you, deliver them and keep most of the delivery fee.',
      [chip(WhereToVote, 'nearYou', 'Near you'), chip(Payments, 'earnings', 'Earnings', true)]),
    slide('agent', 'refer', Storefront, 'Bring shops. Earn on their sales.',
      'Share your agent code. Get a bonus when a shop gets going, then a commission on every completed sale.',
      [chip(PersonAddAlt1, 'yourCode', 'Your code'), chip(Paid, 'everySale', 'On every sale', true)]),
    slide('agent', 'grow', TrendingUp, 'Help them sell more',
      'Help your shops add products and land their first orders. Their growth is your income.',
      [chip(AddBox, 'products', 'Products'), chip(ReceiptLong, 'firstOrders', 'First orders', true)]),
  ],
  business: [
    slide('business', 'channels', Storefront, 'Sell. Rent. Export.',
      'Your products, your rentals and your exports, all in one app.',
      [chip(Sell, 'sell', 'Sell'), chip(Key, 'rent', 'Rent'), chip(Public, 'export', 'Export', true)]),
    // Follow-up: once courier send (parcel sending) ships, add it as a
    // fulfilment option on this slide (and the shopper "receive" slide if
    // clients can send parcels). Do not mention it in copy until then.
    slide('business', 'fulfil', LocalShipping, 'Deliver your way',
      'Delivery by our agents or pickup at your store. You choose for each location.',
      [chip(TwoWheeler, 'delivery', 'Delivery', true), chip(Store, 'pickup', 'Pickup')]),
    slide('business', 'pay', MobileFriendly, 'Get paid in the app',
      'Customers pay by Mobile Money or card, depending on the country. Follow every order from your phone.',
      [chip(PhoneAndroid, 'mobileMoney', 'Mobile Money', true), chip(CreditCard, 'card', 'Card')]),
  ],
  client: [
    slide('client', 'discover', ShoppingBag, 'Buy. Rent. Import.',
      'Shop stores near you, rent what you need and order goods from abroad.',
      [chip(ShoppingCart, 'buy', 'Buy', true), chip(Key, 'rent', 'Rent'), chip(Flight, 'import', 'Import')]),
    slide('client', 'receive', TwoWheeler, 'Delivered or picked up',
      'Get it delivered by a nearby agent, or pick it up at the store.',
      [chip(Home, 'delivery', 'Delivery', true), chip(Store, 'pickup', 'Pickup')]),
    slide('client', 'pay', MobileFriendly, 'Pay right in the app',
      'Mobile Money or card, depending on your country. And your delivery isn’t done until you say so.',
      [chip(PhoneAndroid, 'mobileMoney', 'Mobile Money', true), chip(CreditCard, 'card', 'Card')]),
  ],
};

export const ROLE_INTRO_CTA: Record<RoleIntroPersona, { key: string; label: string }> = {
  agent: { key: 'roleIntro.agent.cta', label: 'Start earning' },
  business: { key: 'roleIntro.business.cta', label: 'Set up my store' },
  client: { key: 'roleIntro.client.cta', label: 'Start shopping' },
};

export const ROLE_INTRO_BADGE: Record<RoleIntroPersona, { key: string; label: string }> = {
  agent: { key: 'roleIntro.badge.agent', label: 'For agents' },
  business: { key: 'roleIntro.badge.business', label: 'For businesses' },
  client: { key: 'roleIntro.badge.client', label: 'For shoppers' },
};
