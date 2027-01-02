import { lazy } from 'react';

/** Route-level code splitting; prefetch hot paths from home. */
export const AboutUsPage = lazy(() =>
  import('../components/pages/AboutUsPage')
);
export const AdminCommissionAccounts = lazy(() =>
  import('../components/pages/AdminCommissionAccounts')
);
export const AdminConfigurationPage = lazy(() =>
  import('../components/pages/AdminConfigurationPage')
);
export const AdminPendingMobilePaymentsPage = lazy(() =>
  import('../components/pages/AdminPendingMobilePaymentsPage')
);
export const AdminAccountRechargePage = lazy(() =>
  import('../components/pages/AdminAccountRechargePage')
);
export const AdminPaymentProgramsPage = lazy(() =>
  import('../components/pages/AdminPaymentProgramsPage')
);
export const WalletHubPage = lazy(() =>
  import('../components/pages/WalletHubPage')
);
export const CashAdvancePage = lazy(() =>
  import('../components/pages/PaymentProgramPages').then((mod) => ({
    default: mod.CashAdvancePage,
  }))
);
export const PurchaseCreditsPage = lazy(() =>
  import('../components/pages/PaymentProgramPages').then((mod) => ({
    default: mod.PurchaseCreditsPage,
  }))
);
export const PaymentSchedulesPage = lazy(() =>
  import('../components/pages/PaymentProgramPages').then((mod) => ({
    default: mod.PaymentSchedulesPage,
  }))
);
export const PaymentScheduleDetailPage = lazy(() =>
  import('../components/pages/PaymentScheduleDetailPage').then((mod) => ({
    default: mod.PaymentScheduleDetailPage,
  }))
);
export const AdminPerformancePage = lazy(() =>
  import('../components/pages/AdminPerformancePage')
);
export const AdminMapPage = lazy(() =>
  import('../components/pages/admin/AdminMapPage')
);
export const AdminCountryAdminsPage = lazy(() =>
  import('../components/pages/admin/AdminCountryAdminsPage')
);
export const AdminCreditsPage = lazy(() =>
  import('../components/pages/AdminCreditsPage')
);
export const AdminSiteEventsPage = lazy(() =>
  import('../components/pages/AdminSiteEventsPage')
);
export const AdminBroadcastsPage = lazy(() =>
  import('../components/pages/AdminBroadcastsPage')
);
export const AdminManageAgents = lazy(() =>
  import('../components/pages/AdminManageAgents')
);
export const AdminManageBusinesses = lazy(() =>
  import('../components/pages/AdminManageBusinesses')
);
export const AdminBusinessReliabilityPage = lazy(() =>
  import('../components/pages/AdminBusinessReliabilityPage')
);
export const AdminBoostsReviewPage = lazy(() =>
  import('../components/pages/admin/AdminBoostsReviewPage')
);
export const AdminPickupOpsPage = lazy(() =>
  import('../components/pages/AdminPickupOpsPage')
);
export const AdminOrdersPage = lazy(() =>
  import('../components/pages/admin/AdminOrdersPage')
);
export const AdminOrderDetailPage = lazy(() =>
  import('../components/pages/admin/AdminOrderDetailPage')
);
export const AdminLocationTransfersPage = lazy(() =>
  import('../components/pages/AdminLocationTransfersPage')
);
export const AdminManageClients = lazy(() =>
  import('../components/pages/AdminManageClients')
);
export const AdminRentalListingsModerationPage = lazy(() =>
  import('../components/pages/AdminRentalListingsModerationPage')
);
export const AdminRentalAiReviewsPage = lazy(() =>
  import('../components/pages/AdminRentalAiReviewsPage')
);
export const AdminItemsModerationPage = lazy(() =>
  import('../components/pages/AdminItemsModerationPage')
);
export const AdminContentReportsPage = lazy(() =>
  import('../components/pages/AdminContentReportsPage')
);
export const AdminReelsModerationPage = lazy(() =>
  import('../components/pages/AdminReelsModerationPage')
);
export const AdminReelAiReviewsPage = lazy(() =>
  import('../components/pages/AdminReelAiReviewsPage')
);
export const AdminItemAiReviewsPage = lazy(() =>
  import('../components/pages/AdminItemAiReviewsPage')
);
export const AdminItemAppealsPage = lazy(() =>
  import('../components/pages/AdminItemAppealsPage')
);
export const AdminItemAppealDetailPage = lazy(() =>
  import('../components/pages/AdminItemAppealDetailPage')
);
export const AdminInspectionDisputesPage = lazy(() =>
  import('../components/pages/AdminInspectionDisputesPage')
);
export const AdminConditionDeclinesPage = lazy(() =>
  import('../components/pages/AdminConditionDeclinesPage')
);
export const AdminInspectionCasePage = lazy(() =>
  import('../components/pages/AdminInspectionCasePage')
);
export const AdminUserDocumentsPage = lazy(() =>
  import('../components/pages/AdminUserDocumentsPage')
);
export const AdminUserMessagesPage = lazy(() =>
  import('../components/pages/AdminUserMessagesPage')
);
export const CountryOnboardingPage = lazy(() =>
  import('../components/pages/CountryOnboardingPage')
);
export const ApplicationSetupPage = lazy(() =>
  import('../components/pages/ApplicationSetupPage')
);
export const BrandsManagementPage = lazy(() =>
  import('../components/pages/BrandsManagementPage')
);
export const BusinessAnalyticsPage = lazy(() =>
  import('../components/pages/BusinessAnalyticsPage')
);
export const BusinessClientCitiesPage = lazy(() =>
  import('../components/pages/BusinessClientCitiesPage')
);
export const BusinessAccountsPage = lazy(() =>
  import('../components/pages/BusinessAccountsPage')
);
export const BusinessDashboardMorePage = lazy(() =>
  import('../components/pages/BusinessDashboardMorePage')
);
export const BusinessDashboardCatalogMenuPage = lazy(() =>
  import('../components/pages/BusinessDashboardCatalogMenuPage')
);
export const BusinessDashboardTodoPage = lazy(() =>
  import('../components/pages/BusinessDashboardTodoPage')
);
export const BusinessReelsMinePage = lazy(() =>
  import('../components/pages/BusinessReelsMinePage')
);
export const BusinessDashboardAdminPage = lazy(() =>
  import('../components/pages/BusinessDashboardAdminPage')
);
export const AdminToolsLayout = lazy(() =>
  import('../components/admin/AdminToolsLayout')
);
export const BusinessRefundRequestsPage = lazy(() =>
  import('../components/pages/BusinessRefundRequestsPage')
);
export const DeliveryConfirmPage = lazy(() =>
  import('../components/pages/DeliveryConfirmPage')
);
export const AdminCashDeliveryPage = lazy(() =>
  import('../components/pages/admin/AdminCashDeliveryPage')
);

export const AdminDeliveryDisputesPage = lazy(() =>
  import('../components/pages/AdminDeliveryDisputesPage')
);
export const AdminWithdrawalRequestsPage = lazy(() =>
  import('../components/pages/admin/AdminWithdrawalRequestsPage')
);
export const AdminCashReimbursementsPage = lazy(() =>
  import('../components/pages/admin/AdminCashReimbursementsPage')
);
export const AdminRefundsPage = lazy(() =>
  import('../components/pages/AdminRefundsPage')
);
export const BusinessImagesPage = lazy(() =>
  import('../components/pages/BusinessImagesPage')
);
export const BusinessBoostsPage = lazy(() =>
  import('../components/pages/BusinessBoostsPage')
);
export const BusinessBoostCreatePage = lazy(() =>
  import('../components/pages/BusinessBoostCreatePage')
);
export const BusinessBoostDetailPage = lazy(() =>
  import('../components/pages/BusinessBoostDetailPage')
);
export const BusinessAiTokensPage = lazy(() =>
  import('../components/pages/BusinessAiTokensPage')
);
export const BusinessAiImageCleanupReviewPage = lazy(() =>
  import('../components/pages/BusinessAiImageCleanupReviewPage')
);
export const BusinessReviewQueuePage = lazy(() =>
  import('../components/pages/BusinessReviewQueuePage')
);
export const BusinessReviewItemPage = lazy(() =>
  import('../components/pages/BusinessReviewItemPage')
);
export const BusinessItemsPage = lazy(() =>
  import('../components/pages/BusinessItemsPage')
);
export const UrlProductImportPage = lazy(() =>
  import('../components/pages/UrlProductImportPage')
);
export const BusinessLocationsPage = lazy(() =>
  import('../components/pages/BusinessLocationsPage')
);
export const BusinessLocationMenuSettingsPage = lazy(
  () => import('../components/pages/BusinessLocationMenuSettingsPage')
);
export const BusinessLocationSettingsPage = lazy(() =>
  import('../components/pages/BusinessLocationSettingsPage')
);
export const ApplicantsScreen = lazy(() =>
  import('../components/business/dedicated-agents/ApplicantsScreen')
);
export const BusinessIntegrationsPage = lazy(() =>
  import('../components/pages/BusinessIntegrationsPage')
);
export const BusinessRentalItemEditPage = lazy(() =>
  import('../components/pages/BusinessRentalItemEditPage')
);
export const BusinessRentalItemViewPage = lazy(() =>
  import('../components/pages/BusinessRentalItemViewPage')
);
export const BusinessRentalItemActivityPage = lazy(() =>
  import('../components/pages/BusinessRentalItemActivityPage')
);
export const BusinessRentalAiProposalPage = lazy(() =>
  import('../components/pages/BusinessRentalAiProposalPage')
);
export const BusinessItemAiProposalPage = lazy(() =>
  import('../components/pages/BusinessItemAiProposalPage')
);
export const BusinessRentalsCatalogPage = lazy(() =>
  import('../components/pages/BusinessRentalsCatalogPage')
);
export const BusinessRentalsPage = lazy(() =>
  import('../components/pages/BusinessRentalsPage')
);
export const BusinessRentalsRequestsPage = lazy(() =>
  import('../components/pages/BusinessRentalsRequestsPage')
);
export const BusinessRentalsSchedulePage = lazy(() =>
  import('../components/pages/BusinessRentalsSchedulePage')
);
export const RentalItemImagesPage = lazy(() =>
  import('../components/pages/RentalItemImagesPage')
);
export const CartPage = lazy(
  () =>
    import(
      /* webpackPrefetch: true */
      '../components/pages/CartPage'
    )
);
export const ClientRentalRequestsPage = lazy(() =>
  import('../components/pages/ClientRentalRequestsPage')
);
export const ClientProductInterestPage = lazy(() =>
  import('../components/pages/ClientProductInterestPage')
);
export const BusinessProductInterestPage = lazy(() =>
  import('../components/pages/BusinessProductInterestPage')
);
export const ClientExportOrdersPage = lazy(() =>
  import('../components/pages/ClientExportOrdersPage')
);
export const ClientExportOrderDetailPage = lazy(() =>
  import('../components/pages/ClientExportOrderDetailPage')
);
export const AdminExportOrdersPage = lazy(() =>
  import('../components/pages/admin/AdminExportOrdersPage')
);
export const AdminExportOrderDetailPage = lazy(() =>
  import('../components/pages/admin/AdminExportOrderDetailPage')
);
export const AgentExportOrdersPage = lazy(() =>
  import('../components/pages/AgentExportOrdersPage')
);
export const BusinessExportOrderDetailPage = lazy(() =>
  import('../components/pages/BusinessExportOrderDetailPage')
);
export const BusinessExportOrdersPage = lazy(() =>
  import('../components/pages/BusinessExportOrdersPage')
);
export const RentalRequestSubmittedPage = lazy(() =>
  import('../components/pages/RentalRequestSubmittedPage')
);
export const RentalReservedPage = lazy(() =>
  import('../components/pages/RentalReservedPage')
);
export const CategoriesManagementPage = lazy(() =>
  import('../components/pages/CategoriesManagementPage')
);
export const CheckoutPage = lazy(() =>
  import('../components/pages/CheckoutPage')
);
export const StripeReturnPage = lazy(() =>
  import('../components/pages/StripeReturnPage')
);
export const ConnectOnboardingReturnPage = lazy(() =>
  import('../components/pages/ConnectOnboardingReturnPage')
);
export const StripePaymentSuccessPage = lazy(() =>
  import('../components/pages/StripePaymentSuccessPage')
);
export const CompleteProfile = lazy(() =>
  import('../components/pages/CompleteProfile')
);
export const SelectPersonaPage = lazy(() =>
  import('../components/pages/SelectPersonaPage')
);
export const InviteAcceptPage = lazy(() =>
  import('../components/pages/InviteAcceptPage')
);
export const BusinessTeamPage = lazy(() =>
  import('../components/pages/BusinessTeamPage')
);
export const DelegateOrdersPage = lazy(() =>
  import('../components/pages/DelegateOrdersPage')
);
export const DelegateManageOrderPage = lazy(() =>
  import('../components/pages/DelegateManageOrderPage')
);
export const DelegateFailedDeliveriesPage = lazy(() =>
  import('../components/pages/DelegateFailedDeliveriesPage')
);
export const DelegateFailedPickupsPage = lazy(() =>
  import('../components/pages/DelegateFailedPickupsPage')
);
export const DocumentManagementPage = lazy(() =>
  import('../components/pages/DocumentManagementPage').then((m) => ({
    default: m.DocumentManagementPage,
  }))
);
export const FailedDeliveriesPage = lazy(() =>
  import('../components/pages/FailedDeliveriesPage')
);
export const FailedPickupsPage = lazy(() =>
  import('../components/pages/FailedPickupsPage')
);
export const FirstRentalItemOnboardingPage = lazy(() =>
  import('../components/pages/FirstRentalItemOnboardingPage')
);
export const AddSaleItemFromImagePage = lazy(() =>
  import('../components/pages/AddSaleItemFromImagePage')
);
export const BusinessMerchantAgreementPage = lazy(() =>
  import('../components/pages/BusinessMerchantAgreementPage').then((m) => ({
    default: m.BusinessMerchantAgreementPage,
  }))
);
export const FirstSaleItemOnboardingPage = lazy(() =>
  import('../components/pages/FirstSaleItemOnboardingPage')
);
export const OtpAuthPage = lazy(() =>
  import('../components/pages/OtpAuthPage')
);
export const PrivacyPolicyPage = lazy(() =>
  import('../components/pages/PrivacyPolicyPage')
);
export const TermsOfServicePage = lazy(() =>
  import('../components/pages/TermsOfServicePage')
);
export const SignupPage = lazy(() =>
  import('../components/pages/SignupPage')
);
export const AgentDashboard = lazy(() =>
  import('../components/pages/AgentDashboard')
);
export const AgentDesignatedPage = lazy(() =>
  import('../components/pages/AgentDesignatedPage')
);
export const AgentDedicatedAssignmentsPage = lazy(() =>
  import('../components/pages/AgentDedicatedAssignmentsPage')
);
export const AgentAgreementPage = lazy(() =>
  import('../components/pages/AgentAgreementPage')
);
export const FAQ = lazy(() => import('../components/pages/FAQ'));
export const ItemDetailPage = lazy(
  () =>
    import(
      /* webpackPrefetch: true */
      '../components/pages/ItemDetailPage'
    )
);
export const ItemSeoShareRedirectPage = lazy(() =>
  import('../components/pages/ItemSeoShareRedirectPage')
);
export const RentalBookingDetailPage = lazy(() =>
  import('../components/pages/RentalBookingDetailPage')
);
export const RentalListingDetailPage = lazy(() =>
  import('../components/pages/RentalListingDetailPage')
);
export const RentalsPage = lazy(() =>
  import('../components/pages/RentalsPage')
);
export const ItemsPage = lazy(
  () =>
    import(
      /* webpackPrefetch: true */
      '../components/pages/ItemsPage'
    )
);
export const FoodsPage = lazy(() => import('../components/pages/FoodsPage'));
export const LikesPage = lazy(() => import('../components/pages/LikesPage'));
export const FollowingPage = lazy(() => import('../components/pages/FollowingPage'));
export const StorePage = lazy(() => import('../components/pages/StorePage'));
export const StoreOrRestaurantPage = lazy(() => import('../components/pages/StoreOrRestaurantPage'));
export const StorePosterPage = lazy(
  () => import('../components/pages/StorePosterPage')
);
export const StoresIndexPage = lazy(
  () => import('../components/pages/StoresIndexPage')
);
export const ItemViewPage = lazy(() =>
  import('../components/pages/ItemViewPage')
);
export const DealsPage = lazy(() =>
  import('../components/pages/DealsPage')
);
export const CollectionsIndexPage = lazy(() =>
  import('../components/pages/CollectionsIndexPage')
);
export const CategoriesBrowsePage = lazy(() =>
  import('../components/pages/CategoriesBrowsePage')
);
export const CollectionLandingPage = lazy(() =>
  import('../components/pages/CollectionLandingPage')
);
export const ExportsPage = lazy(() =>
  import('../components/pages/ExportsPage')
);
export const ExportsFromCountryPage = lazy(() =>
  import('../components/pages/ExportsFromCountryPage')
);
export const ExportSellersPage = lazy(() =>
  import('../components/pages/ExportSellersPage')
);
export const ExportSellerPage = lazy(() =>
  import('../components/pages/ExportSellerPage')
);
export const ForBusinessPage = lazy(() =>
  import('../components/pages/ForBusinessPage')
);
export const AgentLandingPage = lazy(() =>
  import('../components/pages/AgentLandingPage')
);
export const ManageOrderPage = lazy(() =>
  import('../components/pages/ManageOrderPage')
);
export const OrderMessagesPage = lazy(() =>
  import('../components/pages/OrderMessagesPage')
);
export const DelegateOrderMessagesPage = lazy(() =>
  import('../components/pages/DelegateOrderMessagesPage')
);
export const ItemConversationPage = lazy(() =>
  import('../components/pages/ItemConversationPage').then((m) => ({
    default: m.ItemConversationPage,
  }))
);

export const MessagesCenterPage = lazy(() =>
  import('../components/pages/MessagesCenterPage').then((m) => ({
    default: m.MessagesCenterPage,
  }))
);
export const OrderConfirmationPage = lazy(() =>
  import('../components/pages/OrderConfirmationPage')
);
export const MobileMoneyAwaitingPaymentPage = lazy(() =>
  import('../components/pages/MobileMoneyAwaitingPaymentPage')
);
export const AnonAddressPage = lazy(() =>
  import('../components/pages/AnonAddressPage')
);
export const PlaceOrderPage = lazy(() =>
  import('../components/pages/PlaceOrderPage')
);
export const Profile = lazy(() => import('../components/pages/Profile'));
export const SavedRecipientsPage = lazy(
  () => import('../components/pages/SavedRecipientsPage')
);
export const NotificationPreferencesPage = lazy(
  () => import('../components/pages/NotificationPreferencesPage')
);
export const KitchenModePage = lazy(
  () => import('../components/pages/KitchenModePage')
);
export const AppDeepLinkPage = lazy(
  () => import('../components/pages/AppDeepLinkPage')
);
export const ProfileDeleteRequestPage = lazy(() =>
  import('../components/pages/ProfileDeleteRequestPage')
);
export const AssistantPage = lazy(() =>
  import('../components/pages/AssistantPage')
);
export const SupportPage = lazy(() =>
  import('../components/pages/SupportPage')
);
export const BlogIndexPage = lazy(() =>
  import('../components/pages/BlogIndexPage')
);
export const BlogArticlePage = lazy(() =>
  import('../components/pages/BlogArticlePage')
);
export const SupportTicketsPage = lazy(() =>
  import('../components/pages/SupportTicketsPage')
);

export const PricingPage = lazy(() =>
  import('../components/pages/PricingPage')
);
export const ComparisonPage = lazy(() =>
  import('../components/pages/ComparisonPage')
);
export const NotFoundPage = lazy(() =>
  import('../components/pages/NotFoundPage')
);
