import { PlatformPermissions } from '../constants/platformPermissions';
import type { AdminGroupId } from './businessHomeMode';

/**
 * The Admin hub tiles: the 16 admin modules the business app already had
 * (12 Home cards + 4 Menu-only Admin rows, de-duplicated) plus Content
 * reports, whose screen existed with no entry point. Same permission checks.
 */
export interface BusinessAdminTile {
  id: string;
  group: AdminGroupId;
  icon: string;
  titleKey: string;
  titleDefault: string;
  subtitleKey: string;
  subtitleDefault: string;
  screen: string;
}

type Can = (permission: string) => boolean;

interface TileDef extends BusinessAdminTile {
  visible: (can: Can, extra: { dedicatedAgents: boolean; superuser: boolean }) => boolean;
}

const P = PlatformPermissions;
const anyOf =
  (...perms: string[]) =>
  (can: Can) =>
    perms.some((p) => can(p));

const TILES: TileDef[] = [
  {
    id: 'users', group: 'people', icon: 'account-group-outline', screen: 'AdminUsers',
    titleKey: 'admin.users.title', titleDefault: 'Manage users',
    subtitleKey: 'admin.users.menuSubtitle', subtitleDefault: 'Clients, businesses, agents',
    visible: anyOf(P.MANAGE_CLIENTS, P.MANAGE_BUSINESSES, P.MANAGE_AGENTS),
  },
  {
    id: 'business-verification', group: 'people', icon: 'store-check-outline', screen: 'AdminBusinessesList',
    titleKey: 'admin.businesses.dashboardTitle', titleDefault: 'Business verification',
    subtitleKey: 'admin.businesses.subtitle', subtitleDefault: 'Review merchant contracts and ID',
    visible: anyOf(P.MANAGE_BUSINESSES),
  },
  {
    id: 'dedicated-agents', group: 'people', icon: 'store-clock-outline', screen: 'AdminDedicatedAgents',
    titleKey: 'admin.dedicatedAgents.title', titleDefault: 'Dedicated agents',
    subtitleKey: 'admin.dedicatedAgents.menuSubtitle', subtitleDefault: 'Assign agents to store pickup slots',
    visible: (_can, extra) => extra.dedicatedAgents,
  },
  {
    id: 'order-operations', group: 'operations', icon: 'clipboard-alert-outline', screen: 'AdminOrders',
    titleKey: 'admin.orders.title', titleDefault: 'Order operations',
    subtitleKey: 'admin.orders.menuSubtitle', subtitleDefault: 'Intervene on at-risk orders across businesses',
    visible: anyOf(P.ORDERS_CROSS_BUSINESS),
  },
  {
    id: 'ops-follow-ups', group: 'operations', icon: 'trophy-outline', screen: 'AdminCredits',
    titleKey: 'admin.credits.pageTitle', titleDefault: 'Ops follow-ups',
    subtitleKey: 'admin.credits.menuSubtitle', subtitleDefault: 'Escalations, call-backs, and follow-up progress',
    visible: anyOf(P.OPS_CREDITS),
  },
  {
    id: 'whatsapp-inbox', group: 'operations', icon: 'whatsapp', screen: 'AdminWhatsAppInbox',
    titleKey: 'admin.whatsappInbox.title', titleDefault: 'WhatsApp inbox',
    subtitleKey: 'admin.whatsappInbox.menuSubtitle', subtitleDefault: 'Reply to customer support chats',
    visible: anyOf(P.OPS_WHATSAPP_INBOX),
  },
  {
    // Superusers only: the boost API lets only a superuser act for another business.
    id: 'boost-business', group: 'moderation', icon: 'bullhorn-outline', screen: 'AdminBoostBusinessPicker',
    titleKey: 'admin.boostBusiness.title', titleDefault: 'Boost a business',
    subtitleKey: 'admin.boostBusiness.subtitle', subtitleDefault: 'Create and pay for a boost ad for any business',
    visible: (_can, extra) => extra.superuser,
  },
  {
    id: 'item-moderation', group: 'moderation', icon: 'clipboard-text-outline', screen: 'AdminItemModeration',
    titleKey: 'admin.items.moderation.dashboardTitle', titleDefault: 'Sale item moderation',
    subtitleKey: 'admin.items.moderation.dashboardDescription', subtitleDefault: 'Approve or reject sale items',
    visible: anyOf(P.MODERATE_ITEMS),
  },
  {
    id: 'item-ai-audit', group: 'moderation', icon: 'creation', screen: 'AdminItemAiReviews',
    titleKey: 'admin.items.aiReviews.dashboardTitle', titleDefault: 'Sale item AI audit',
    subtitleKey: 'admin.items.aiReviews.dashboardDescription', subtitleDefault: 'Review AI decisions on sale items',
    visible: anyOf(P.MODERATE_ITEMS),
  },
  {
    id: 'rental-moderation', group: 'moderation', icon: 'clipboard-check-outline', screen: 'AdminRentalListingsModeration',
    titleKey: 'admin.rentals.moderation.dashboardTitle', titleDefault: 'Rental listing moderation',
    subtitleKey: 'admin.rentals.moderation.dashboardDescription', subtitleDefault: 'Approve or reject rental listings',
    visible: anyOf(P.MODERATE_RENTALS),
  },
  {
    id: 'rental-ai-audit', group: 'moderation', icon: 'robot-outline', screen: 'AdminRentalAiReviews',
    titleKey: 'admin.rentals.aiReviews.dashboardTitle', titleDefault: 'AI review audit',
    subtitleKey: 'admin.rentals.aiReviews.dashboardDescription', subtitleDefault: 'Review AI decisions on rentals',
    visible: anyOf(P.MODERATE_RENTALS),
  },
  {
    id: 'reel-moderation', group: 'moderation', icon: 'movie-open-outline', screen: 'AdminReelModeration',
    titleKey: 'admin.reels.moderation.dashboardTitle', titleDefault: 'Reel moderation',
    subtitleKey: 'admin.reels.moderation.dashboardDescription', subtitleDefault: 'Watch and approve or reject reels',
    visible: anyOf(P.MODERATE_ITEMS),
  },
  {
    id: 'reel-ai-audit', group: 'moderation', icon: 'robot-outline', screen: 'AdminReelAiReviews',
    titleKey: 'admin.reels.aiReviews.dashboardTitle', titleDefault: 'Reel AI audit',
    subtitleKey: 'admin.reels.aiReviews.dashboardDescription', subtitleDefault: 'Review AI decisions on reels',
    visible: anyOf(P.MODERATE_ITEMS),
  },
  {
    id: 'content-reports', group: 'moderation', icon: 'flag-outline', screen: 'AdminContentReports',
    titleKey: 'business.adminHub.contentReports.title', titleDefault: 'Content reports',
    subtitleKey: 'business.adminHub.contentReports.subtitle', subtitleDefault: 'Reports from shoppers on items and stores',
    // Same permission the /content-reports/admin endpoints require.
    visible: anyOf(P.MODERATE_ITEMS),
  },
  {
    id: 'all-items', group: 'catalog', icon: 'package-variant-closed', screen: 'AdminItemsBrowser',
    titleKey: 'admin.itemsBrowser.dashboardTitle', titleDefault: 'All items',
    subtitleKey: 'admin.itemsBrowser.menuSubtitle', subtitleDefault: 'Search, edit, and clean up sale items',
    visible: anyOf(P.CATALOG_CROSS_BUSINESS),
  },
  {
    id: 'hq-recharge', group: 'finance', icon: 'bank-plus', screen: 'AccountRecharge',
    titleKey: 'admin.accountRecharge.screenTitle', titleDefault: 'HQ Account Recharge',
    subtitleKey: 'admin.accountRecharge.subtitle', subtitleDefault: 'Collect from a mobile number to top up the HQ account',
    visible: anyOf(P.RECHARGE_ACCOUNT),
  },
  {
    id: 'platform-performance', group: 'platform', icon: 'chart-line', screen: 'AdminPerformance',
    titleKey: 'admin.performance.title', titleDefault: 'Platform performance',
    subtitleKey: 'admin.performance.subtitle', subtitleDefault: 'Enrollment and catalog growth',
    visible: anyOf(P.DASHBOARD_PLATFORM_STATS),
  },
  {
    id: 'global-messaging', group: 'platform', icon: 'bullhorn-outline', screen: 'AdminBroadcasts',
    titleKey: 'admin.broadcasts.title', titleDefault: 'Global messaging',
    subtitleKey: 'admin.broadcasts.menuSubtitle', subtitleDefault: 'Send targeted notifications to users',
    visible: anyOf(P.OPS_USER_MESSAGES),
  },
];

/** Every tile id, in hub order (17 = 16 existing modules + Content reports). */
export const BUSINESS_ADMIN_TILE_IDS = TILES.map((tile) => tile.id);

export function businessAdminTilesFor(
  can: Can,
  isSuperuser: boolean,
  extra: { dedicatedAgents: boolean }
): BusinessAdminTile[] {
  const allowed: Can = (p) => isSuperuser || can(p);
  return TILES.filter((tile) => tile.visible(allowed, { ...extra, superuser: isSuperuser })).map(
    ({ visible: _visible, ...tile }) => tile
  );
}
