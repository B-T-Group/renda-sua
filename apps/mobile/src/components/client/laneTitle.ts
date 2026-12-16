import type { TFunction } from 'i18next';
import type { HomeLane } from './HomeLaneSwitcher';

/** Lane name shown as the centered title under the lane menu. Same words as the menu. */
export function laneTitle(t: TFunction, lane: HomeLane): string {
  switch (lane) {
    case 'rentals':
      return t('client.home.lane.rentals', 'Rentals');
    case 'exports':
      return t('client.home.lane.exports', 'Exports');
    case 'food':
      return t('client.home.lane.food', 'Food');
    default:
      return t('client.home.lane.shop', 'Shop');
  }
}
