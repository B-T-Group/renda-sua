import {
  AccountBalance as AccountBalanceIcon,
  Person as AgentIcon,
  TrendingUp as AnalyticsIcon,
  Business as BizIcon,
  Label as BrandIcon,
  Category as CategoryIcon,
  FactCheck as RentalModerationIcon,
  CalendarMonth as RentalCalendarIcon,
  Description as DocumentsIcon,
  Error as ErrorIcon,
  Inbox as RentalInboxIcon,
  Inventory2 as ItemsIcon,
  IntegrationInstructions as IntegrationsIcon,
  LocationOn as LocationsIcon,
  Assignment as OrdersIcon,
  Settings as SettingsIcon,
  Storefront as RentalCatalogIcon,
  Group as UsersIcon,
  Image as ImageIcon,
  Payments as PaymentsIcon,
  Public as PublicIcon,
  Map as MapIcon,
  MoneyOff as RefundsIcon,
  AccountBalanceWallet as CashReconciliationIcon,
  MoreHoriz as MoreIcon,
  AddCard as RechargeIcon,
  Campaign as CampaignIcon,
} from '@mui/icons-material';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { BusinessDashboardModule } from '../components/business/BusinessDashboardModuleCard';
import type { DashboardAggregates } from './useDashboardAggregates';
import { PlatformPermissions } from '../constants/platformPermissions';
import { usePermissions } from './usePermissions';
import { brandTokens } from '../theme/brandTokens';

interface UseBusinessDashboardModulesOptions {
  aggregates: DashboardAggregates | null;
  isRentalFocused: boolean;
  itemAppealsPending?: number | null;
  pendingFailedPickupsCount?: number | null;
}

export function useBusinessDashboardModules({
  aggregates,
  isRentalFocused,
  itemAppealsPending = null,
  pendingFailedPickupsCount = null,
}: UseBusinessDashboardModulesOptions) {
  const { t } = useTranslation();
  const { can, isSuperuser } = usePermissions();

  return useMemo(() => {
    const ordersTotalNonCancelled = aggregates?.ordersTotal ?? 0;
    const orderCountByStatus = aggregates?.ordersByStatus ?? {};
    const itemCount = aggregates?.itemCount ?? 0;
    const locationCount = aggregates?.locationCount ?? 0;
    const pendingFailedDeliveriesCount =
      aggregates?.pendingFailedDeliveriesCount ?? 0;
    const pendingCashReconciliationCount =
      aggregates?.pendingCashReconciliationCount ?? 0;

    const primaryOrderModules: BusinessDashboardModule[] = [];
    if (ordersTotalNonCancelled > 0) {
      primaryOrderModules.push({
        title: t('common.orders'),
        description: t('business.dashboard.ordersDescription'),
        icon: <OrdersIcon sx={{ fontSize: 40 }} />,
        count: ordersTotalNonCancelled,
        color: brandTokens.primary.main,
        path: '/orders',
        orderCountByStatus,
      });
    }
    if (pendingCashReconciliationCount > 0) {
      primaryOrderModules.push({
        title: t(
          'business.dashboard.cashReconciliationTitle',
          'Cash reconciliation'
        ),
        description: t(
          'business.dashboard.cashReconciliationDescription',
          'Orders completed with a cash exception—collect mobile payment to settle payouts.'
        ),
        icon: <CashReconciliationIcon sx={{ fontSize: 40 }} />,
        count: pendingCashReconciliationCount,
        color: brandTokens.warning.main,
        path: '/orders?cashReconciliation=pending',
        showBadge: true,
      });
    }
    if (pendingFailedDeliveriesCount > 0) {
      primaryOrderModules.push({
        title: t('business.dashboard.failedDeliveries'),
        description: t('business.dashboard.failedDeliveriesDescription'),
        icon: <ErrorIcon sx={{ fontSize: 40 }} />,
        count: pendingFailedDeliveriesCount,
        color: brandTokens.error.main,
        path: '/business/failed-deliveries',
        showBadge: true,
      });
    }

    const moreHubModule: BusinessDashboardModule = {
      title: t('common.more', 'More'),
      description: t(
        'business.dashboard.moreHubDescription',
        'Refund requests, batch orders, rentals, analytics, and more.'
      ),
      icon: <MoreIcon sx={{ fontSize: 40 }} />,
      count: null,
      color: brandTokens.text.secondary,
      path: '/business/dashboard/more',
    };

    const primaryCatalogModules: BusinessDashboardModule[] = [
      {
        title: t('common.items'),
        description: t('business.dashboard.itemsDescription'),
        icon: <ItemsIcon sx={{ fontSize: 40 }} />,
        count: itemCount,
        color: brandTokens.primary.dark,
        path: '/business/items',
      },
      {
        title: t('common.locations'),
        description: t('business.dashboard.locationsDescription'),
        icon: <LocationsIcon sx={{ fontSize: 40 }} />,
        count: locationCount,
        color: brandTokens.info.main,
        path: '/business/locations',
      },
      {
        title: t('locationPicker.settingsTitle', 'Location settings'),
        description: t(
          'locationPicker.settingsSubtitle',
          'Hours, pricing, and details for each location'
        ),
        icon: <LocationsIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.info.main,
        path: '/business/location-settings',
      },
      {
        title: t('delegation.team.title', 'Team'),
        description: t(
          'delegation.team.dashboardDescription',
          'Invite teammates to manage orders at a location.'
        ),
        icon: <UsersIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.success.main,
        path: '/business/team',
      },
    ];

    const catalogMenuHubModule: BusinessDashboardModule = {
      title: t('business.dashboard.catalogMenuTitle', 'Catalog tools'),
      description: t(
        'business.dashboard.catalogMenuDescription',
        'Image libraries and bulk media tools.'
      ),
      icon: <MoreIcon sx={{ fontSize: 40 }} />,
      count: null,
      color: brandTokens.primary.dark,
      path: '/business/dashboard/catalog-menu',
    };

    const catalogMenuModules: BusinessDashboardModule[] = [
      {
        title: t('business.integrations.title', 'Integrations'),
        description: t(
          'business.integrations.dashboardDescription',
          'Connect Shopify and sync catalog and inventory.'
        ),
        icon: <IntegrationsIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.primary.light,
        path: '/business/integrations',
      },
      {
        title: t('business.images.title', 'Item Images Library'),
        description: t(
          'business.images.subtitle',
          'Bulk upload, organize, and connect images to your items.'
        ),
        icon: <ImageIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.primary.dark,
        path: '/business/images',
      },
      {
        title: t(
          'business.rentalImages.dashboardTitle',
          'Rental image library'
        ),
        description: t(
          'business.rentalImages.dashboardDescription',
          'Upload rental photos, run AI cleanup, and link or create rental items.'
        ),
        icon: <ImageIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.info.main,
        path: '/business/rental-images',
      },
    ];

    const morePageOrderModules: BusinessDashboardModule[] = [
      {
        title: t('business.dashboard.batchOrdersTitle', 'Batch process orders'),
        description: t(
          'business.dashboard.batchOrdersDescription',
          'Quickly update the status of multiple orders at once'
        ),
        icon: <OrdersIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.primary.main,
        path: '/orders/batch',
      },
      {
        title: t('business.dashboard.refundsTitle', 'Refund requests'),
        description: t(
          'business.dashboard.refundsDescription',
          'Review and resolve client return and refund requests'
        ),
        icon: <RefundsIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.success.main,
        path: '/business/refunds',
      },
      ...((pendingFailedPickupsCount ?? 0) > 0
        ? [
            {
              title: t('business.dashboard.failedPickups', 'Failed pickups'),
              description: t(
                'business.dashboard.failedPickupsDescription',
                'Cooked-food pickups marked as failed with partial refunds.'
              ),
              icon: <ErrorIcon sx={{ fontSize: 40 }} />,
              count: pendingFailedPickupsCount,
              color: brandTokens.error.main,
              path: '/business/failed-pickups',
              showBadge: true,
            },
          ]
        : []),
    ];

    const rentalModules: BusinessDashboardModule[] = [
      {
        title: t('business.dashboard.rentalCatalogModule', 'Rental catalog'),
        description: t(
          'business.dashboard.rentalCatalogModuleDescription',
          'Rental items, listings per location, preview and edit.'
        ),
        icon: <RentalCatalogIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.success.dark,
        path: '/business/rentals/catalog',
      },
      {
        title: t('business.dashboard.rentalRequestsModule', 'Rental requests'),
        description: t(
          'business.dashboard.rentalRequestsModuleDescription',
          'Incoming client requests and responses.'
        ),
        icon: <RentalInboxIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.success.main,
        path: '/business/rentals/requests',
      },
      {
        title: t('productInterest.businessTitle', 'Product interest'),
        description: t(
          'productInterest.businessHelp',
          'Clients asked to be contacted about these items. Follow up by phone or email outside the app.'
        ),
        icon: <RentalInboxIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.info.main,
        path: '/business/product-interest',
      },
      {
        title: t('exportOrders.nav.business', 'Export orders'),
        description: t(
          'exportOrders.nav.businessDescription',
          'Export orders placed on your products: confirm when goods are ready to ship.'
        ),
        icon: <RentalInboxIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.info.dark,
        path: '/business/export-orders',
      },
      {
        title: t('business.dashboard.rentalScheduleModule', 'Rental schedule'),
        description: t(
          'business.dashboard.rentalScheduleModuleDescription',
          'Calendar of bookings by rental item.'
        ),
        icon: <RentalCalendarIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.success.dark,
        path: '/business/rentals/schedule',
      },
    ];

    const insightModules: BusinessDashboardModule[] = [
      {
        title: t('common.analytics'),
        description: t('business.dashboard.analyticsDescription'),
        icon: <AnalyticsIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.error.dark,
        path: '/business/analytics',
      },
      {
        title: t('business.dashboard.documents'),
        description: t('business.dashboard.documentsDescription'),
        icon: <DocumentsIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.text.secondary,
        path: '/documents',
      },
    ];

    const agentsTotal =
      (aggregates?.agentsVerified ?? 0) + (aggregates?.agentsUnverified ?? 0);
    const businessesTotal =
      (aggregates?.businessesVerified ?? 0) +
      (aggregates?.businessesNotVerified ?? 0);

    const adminModules: BusinessDashboardModule[] = [
      {
        title: t('business.dashboard.manageAgents'),
        description: t('business.dashboard.manageAgentsDescription'),
        icon: <AgentIcon sx={{ fontSize: 40 }} />,
        count: agentsTotal > 0 ? agentsTotal : null,
        countBreakdown:
          agentsTotal > 0
            ? {
                verified: aggregates?.agentsVerified ?? 0,
                other: aggregates?.agentsUnverified ?? 0,
                otherLabel: t('business.dashboard.unverified', 'Unverified'),
              }
            : undefined,
        color: brandTokens.secondary.main,
        requiredAnyPermission: [
          PlatformPermissions.MANAGE_AGENTS,
          PlatformPermissions.USERS_READ,
        ],
        section: 'people',
        path: '/admin/agents',
      },
      {
        title: t('business.dashboard.manageClients'),
        description: t('business.dashboard.manageClientsDescription'),
        icon: <UsersIcon sx={{ fontSize: 40 }} />,
        count: aggregates?.clientCount ?? null,
        color: brandTokens.info.main,
        requiredAnyPermission: [
          PlatformPermissions.MANAGE_CLIENTS,
          PlatformPermissions.USERS_READ,
        ],
        section: 'people',
        path: '/admin/clients',
      },
      {
        title: t('business.dashboard.manageBusinesses'),
        description: t('business.dashboard.manageBusinessesDescription'),
        icon: <BizIcon sx={{ fontSize: 40 }} />,
        count: businessesTotal > 0 ? businessesTotal : null,
        countBreakdown:
          businessesTotal > 0
            ? {
                verified: aggregates?.businessesVerified ?? 0,
                other: aggregates?.businessesNotVerified ?? 0,
                otherLabel: t(
                  'business.dashboard.notVerified',
                  'Not verified'
                ),
              }
            : undefined,
        color: brandTokens.text.muted,
        requiredAnyPermission: [
          PlatformPermissions.MANAGE_BUSINESSES,
          PlatformPermissions.USERS_READ,
        ],
        section: 'people',
        path: '/admin/businesses',
      },
      {
        title: t('admin.countryAdmins.moduleTitle', 'Country admins'),
        description: t(
          'admin.countryAdmins.moduleDescription',
          'Assign admins for a country or specific states'
        ),
        icon: <PublicIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.primary.main,
        superuserOnly: true,
        section: 'people',
        path: '/admin/country-admins',
      },
      {
        title: t(
          'business.dashboard.businessReliability',
          'Business reliability'
        ),
        description: t(
          'business.dashboard.businessReliabilityDescription',
          'Top least reliable merchants by acceptance score'
        ),
        icon: <BizIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.cta.main,
        requiredPermission: PlatformPermissions.ORDERS_CROSS_BUSINESS,
        section: 'operations',
        path: '/admin/business-reliability',
      },
      {
        title: t('business.dashboard.orderOperations', 'Order operations'),
        description: t(
          'business.dashboard.orderOperationsDescription',
          'Intervene on at-risk orders, contact every participant, and redispatch'
        ),
        icon: <OrdersIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.error.main,
        requiredPermission: PlatformPermissions.ORDERS_CROSS_BUSINESS,
        section: 'operations',
        path: '/admin/orders',
      },
      {
        title: t('exportOrders.nav.admin', 'Export orders'),
        description: t(
          'exportOrders.nav.adminDescription',
          'Review export requests, issue proformas, and record payments'
        ),
        icon: <OrdersIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.info.main,
        requiredAnyPermission: [
          PlatformPermissions.EXPORT_REVIEW,
          PlatformPermissions.EXPORT_FINANCE,
        ],
        section: 'operations',
        path: '/admin/export-orders',
      },
      {
        title: t('business.dashboard.mapModule', 'Map'),
        description: t(
          'business.dashboard.mapModuleDescription',
          'See agents and merchants on a map for a market'
        ),
        icon: <MapIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.primary.main,
        requiredPermission: PlatformPermissions.OPS_MAP,
        section: 'operations',
        path: '/admin/map',
      },
      {
        title: t('business.dashboard.pickupOps', 'Pickup health'),
        description: t(
          'business.dashboard.pickupOpsDescription',
          'Live pickup SLA board for orders waiting on agent collection'
        ),
        icon: <OrdersIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.success.dark,
        requiredPermission: PlatformPermissions.ORDERS_CROSS_BUSINESS,
        section: 'operations',
        path: '/admin/pickup-ops',
      },
      {
        title: t('business.dashboard.boostReview', 'Boost review'),
        description: t(
          'business.dashboard.boostReviewDescription',
          'Approve paid boost ads, then activate or pause them on Meta'
        ),
        icon: <CampaignIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.primary.main,
        requiredPermission: PlatformPermissions.MANAGE_BUSINESSES,
        section: 'moderation',
        path: '/admin/boosts',
      },
      {
        title: t(
          'business.dashboard.locationTransfers',
          'Location transfers'
        ),
        description: t(
          'business.dashboard.locationTransfersDescription',
          'Review all business location transfer requests'
        ),
        icon: <BizIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.text.secondary,
        requiredPermission: PlatformPermissions.LOCATIONS_TRANSFERS_ADMIN,
        section: 'operations',
        path: '/admin/location-transfers',
      },
      {
        title: t('business.dashboard.manageBrands'),
        description: t('business.dashboard.manageBrandsDescription'),
        icon: <BrandIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.primary.dark,
        requiredPermission: PlatformPermissions.CONTENT_BRANDS,
        section: 'catalog',
        path: '/content-management/brands',
      },
      {
        title: t('business.dashboard.manageCategories'),
        description: t('business.dashboard.manageCategoriesDescription'),
        icon: <CategoryIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.secondary.light,
        requiredPermission: PlatformPermissions.CONTENT_TAXONOMY,
        section: 'catalog',
        path: '/content-management/categories',
      },
      {
        title: t('business.dashboard.manageCommissionAccounts'),
        description: t(
          'business.dashboard.manageCommissionAccountsDescription'
        ),
        icon: <AccountBalanceIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.primary.main,
        requiredPermission: PlatformPermissions.FINANCIAL_COMMISSIONS,
        section: 'finance',
        path: '/admin/commission-accounts',
      },
      {
        title: t('business.dashboard.manageRentalListingModeration'),
        description: t(
          'business.dashboard.manageRentalListingModerationDescription'
        ),
        icon: <RentalModerationIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.text.secondary,
        requiredPermission: PlatformPermissions.MODERATE_RENTALS,
        section: 'moderation',
        path: '/admin/rental-listings/moderation',
      },
      {
        title: t('business.dashboard.manageInspectionDisputes', 'Inspection disputes'),
        description: t(
          'business.dashboard.manageInspectionDisputesDescription',
          'Review rental condition disputes, record a decision, or confirm a missing handback.'
        ),
        icon: <RentalModerationIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.warning.main,
        requiredPermission: PlatformPermissions.MODERATE_RENTALS,
        section: 'moderation',
        path: '/admin/rental-inspections',
      },
      {
        title: t(
          'business.dashboard.manageRentalAiReviews',
          'Rental AI review audit'
        ),
        description: t(
          'business.dashboard.manageRentalAiReviewsDescription',
          'Review AI auto-approval decisions and apply overrides for prompt tuning.'
        ),
        icon: <RentalModerationIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.text.muted,
        requiredPermission: PlatformPermissions.MODERATE_RENTALS,
        section: 'moderation',
        path: '/admin/rental-listings/ai-reviews',
      },
      {
        title: t(
          'business.dashboard.manageItemModeration',
          'Sale item moderation'
        ),
        description: t(
          'business.dashboard.manageItemModerationDescription',
          'Approve or reject sale items before they go live'
        ),
        icon: <ItemsIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.text.primary,
        requiredPermission: PlatformPermissions.MODERATE_ITEMS,
        section: 'moderation',
        path: '/admin/items/moderation',
      },
      {
        title: t('business.dashboard.manageItemAppeals', 'Item appeals'),
        description: t(
          'business.dashboard.manageItemAppealsDescription',
          'Review merchant appeals of rejected sale items. Oldest SLA first.'
        ),
        icon: <ItemsIcon sx={{ fontSize: 40 }} />,
        count: itemAppealsPending,
        color: brandTokens.warning.main,
        requiredPermission: PlatformPermissions.MODERATE_ITEMS,
        section: 'moderation',
        path: '/admin/item-appeals',
      },
      {
        title: t(
          'business.dashboard.manageItemAiReviews',
          'Sale item AI review audit'
        ),
        description: t(
          'business.dashboard.manageItemAiReviewsDescription',
          'Review AI auto-approval decisions for sale items and apply overrides.'
        ),
        icon: <ItemsIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.text.secondary,
        requiredPermission: PlatformPermissions.MODERATE_ITEMS,
        section: 'moderation',
        path: '/admin/items/ai-reviews',
      },
      {
        title: t(
          'business.dashboard.manageReelModeration',
          'Reel moderation'
        ),
        description: t(
          'business.dashboard.manageReelModerationDescription',
          'Watch uploaded reels and approve or reject them for the public feed.'
        ),
        icon: <ItemsIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.text.primary,
        requiredPermission: PlatformPermissions.MODERATE_ITEMS,
        section: 'moderation',
        path: '/admin/reels/moderation',
      },
      {
        title: t(
          'business.dashboard.manageReelAiReviews',
          'Reel AI review audit'
        ),
        description: t(
          'business.dashboard.manageReelAiReviewsDescription',
          'Review AI auto-approval decisions for reels and apply overrides.'
        ),
        icon: <ItemsIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.text.primary,
        requiredPermission: PlatformPermissions.MODERATE_ITEMS,
        section: 'moderation',
        path: '/admin/reels/ai-reviews',
      },
      {
        title: t('business.dashboard.manageConfigurations'),
        description: t('business.dashboard.manageConfigurationsDescription'),
        icon: <SettingsIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.text.muted,
        requiredPermission: PlatformPermissions.CONFIG_APPLICATION,
        section: 'platform',
        path: '/admin/configurations',
      },
      {
        title: t('business.dashboard.applicationSetup'),
        description: t(
          'business.dashboard.applicationSetupDescription',
          'Configure delivery and application settings for your country'
        ),
        icon: <SettingsIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.success.dark,
        requiredPermission: PlatformPermissions.CONFIG_APPLICATION_SETUP,
        section: 'platform',
        path: '/admin/application-setup',
      },
      {
        title: t(
          'business.dashboard.countryOnboarding',
          'Country onboarding'
        ),
        description: t(
          'business.dashboard.countryOnboardingDescription',
          'Multi-step wizard to configure delivery slots and supported states for a country'
        ),
        icon: <PublicIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.info.main,
        requiredPermission: PlatformPermissions.CONFIG_COUNTRY_ONBOARDING,
        section: 'platform',
        path: '/admin/country-onboarding',
      },
      {
        title: t(
          'business.dashboard.pendingMobilePaymentsModule',
          'Pending mobile payments'
        ),
        description: t(
          'business.dashboard.pendingMobilePaymentsModuleDescription',
          'Stuck MyPVit or Freemopay transactions: view provider status and replay callbacks'
        ),
        icon: <PaymentsIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.primary.dark,
        requiredPermission: PlatformPermissions.FINANCIAL_MOBILE_PAYMENTS,
        section: 'finance',
        path: '/admin/pending-mobile-payments',
      },
      {
        title: t('business.dashboard.withdrawalRequestsModule', 'Withdrawal requests'),
        description: t(
          'business.dashboard.withdrawalRequestsModuleDescription',
          'Manual wallet withdrawals from markets without Mobile Money payouts: approve, pay, or reject'
        ),
        icon: <PaymentsIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.primary.dark,
        requiredPermission: PlatformPermissions.FINANCIAL_MOBILE_PAYMENTS,
        section: 'finance',
        path: '/admin/withdrawal-requests',
      },
      {
        title: t('business.dashboard.cashReimbursementsModule', 'Agent reimbursements'),
        description: t(
          'business.dashboard.cashReimbursementsModuleDescription',
          'Cash agents paid businesses on failed pay-on-delivery orders: approve to credit the agent wallet, or reject'
        ),
        icon: <PaymentsIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.primary.dark,
        requiredPermission: PlatformPermissions.FINANCIAL_MOBILE_PAYMENTS,
        section: 'finance',
        path: '/admin/cash-reimbursements',
      },
      {
        title: t('business.dashboard.accountRechargeModule', 'HQ account recharge'),
        description: t(
          'business.dashboard.accountRechargeModuleDescription',
          'Initiate a mobile-money collection to top up the Rendasua HQ account'
        ),
        icon: <RechargeIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.primary.main,
        requiredPermission: PlatformPermissions.RECHARGE_ACCOUNT,
        section: 'finance',
        path: '/admin/account-recharge',
      },
      {
        title: t('business.dashboard.paymentPrograms', 'Payment programs'),
        description: t(
          'business.dashboard.paymentProgramsDescription',
          'Schedules, cash advances, purchase credits, and partner businesses'
        ),
        icon: <PaymentsIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.secondary.main,
        requiredPermission: PlatformPermissions.PAYMENT_PROGRAMS,
        section: 'finance',
        path: '/admin/payment-programs',
      },
      {
        title: t('business.dashboard.deliveryDisputesModule', 'Delivery reports'),
        description: t(
          'business.dashboard.deliveryDisputesModuleDescription',
          'Client reports on delivered orders, waiting for a decision'
        ),
        icon: <AnalyticsIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.warning.main,
        requiredPermission: PlatformPermissions.ORDERS_CROSS_BUSINESS,
        section: 'operations',
        path: '/admin/delivery-disputes',
      },
      {
        title: t('business.dashboard.cashDeliveryModule', 'Pay on delivery'),
        description: t(
          'business.dashboard.cashDeliveryModuleDescription',
          'Internal agent balances for cash and Mobile Money pay-on-delivery orders, remittances, and reimbursements'
        ),
        icon: <AnalyticsIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.success.main,
        requiredPermission: PlatformPermissions.ORDERS_CROSS_BUSINESS,
        section: 'operations',
        path: '/admin/cash-delivery',
      },
      {
        title: t('business.dashboard.creditsModule', 'Ops follow-ups'),
        description: t(
          'business.dashboard.creditsModuleDescription',
          'Escalations, call-backs, and follow-up progress'
        ),
        icon: <AnalyticsIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.warning.main,
        requiredPermission: PlatformPermissions.OPS_CREDITS,
        section: 'operations',
        path: '/admin/follow-ups',
      },
      {
        title: t('business.dashboard.siteEventsModule', 'Site events'),
        description: t(
          'business.dashboard.siteEventsModuleDescription',
          'Reporting and CSV export for client analytics events'
        ),
        icon: <SettingsIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.text.muted,
        requiredPermission: PlatformPermissions.OPS_SITE_EVENTS,
        section: 'platform',
        path: '/admin/site-events',
      },
      {
        title: t(
          'business.dashboard.broadcastsModule',
          'Global messaging'
        ),
        description: t(
          'business.dashboard.broadcastsModuleDescription',
          'Send targeted push notifications to users by persona and filters'
        ),
        icon: <CampaignIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.primary.dark,
        requiredPermission: PlatformPermissions.OPS_USER_MESSAGES,
        section: 'platform',
        path: '/admin/broadcasts',
      },
      {
        title: t(
          'business.dashboard.performanceModule',
          'Platform performance'
        ),
        description: t(
          'business.dashboard.performanceModuleDescription',
          'Enrollment and catalog growth by market, plus top performing agents'
        ),
        icon: <AnalyticsIcon sx={{ fontSize: 40 }} />,
        count: null,
        color: brandTokens.success.dark,
        requiredPermission: PlatformPermissions.DASHBOARD_PLATFORM_STATS,
        section: 'platform',
        path: '/admin/performance',
      },
    ];

    const adminHubModule: BusinessDashboardModule = {
      title: t('business.dashboard.adminMenuTitle', 'Admin tools'),
      description: t(
        'business.dashboard.adminMenuDescription',
        'Platform administration for agents, businesses, and system settings.'
      ),
      icon: <SettingsIcon sx={{ fontSize: 40 }} />,
      count: null,
      color: brandTokens.text.muted,
      path: '/business/dashboard/admin',
    };

    const visibleAdminModules = adminModules.filter(
      (m) =>
        (!m.superuserOnly || isSuperuser) &&
        (!m.requiredPermission || can(m.requiredPermission)) &&
        (!m.requiredAnyPermission || m.requiredAnyPermission.some(can))
    );

    return {
      isRentalFocused,
      primaryOrderModules,
      moreHubModule,
      primaryCatalogModules,
      catalogMenuHubModule,
      catalogMenuModules,
      morePageOrderModules,
      rentalModules,
      insightModules,
      adminModules: visibleAdminModules,
      adminHubModule,
      hasAdminAccess: isSuperuser || visibleAdminModules.length > 0,
    };
  }, [aggregates, can, isRentalFocused, isSuperuser, itemAppealsPending, pendingFailedPickupsCount, t]);
}
