import {
    Article,
    Assignment,
    Dashboard,
    Description,
    FavoriteBorder,
    InfoOutlined,
    Logout,
    Menu,
    MoreVert,
    People,
    ShoppingCart,
    Storefront,
    SwapHoriz,
} from '@mui/icons-material';
import {
    AppBar,
    Avatar,
    Badge,
    Box,
    Button,
    Chip,
    Container,
    Divider,
    Drawer,
    IconButton,
    List,
    ListItem,
    ListItemButton,
    ListItemIcon,
    ListItemText,
    Menu as MenuComponent,
    MenuItem,
    Stack,
    Toolbar,
    Typography,
    useMediaQuery,
    useTheme,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import { useSnackbar } from 'notistack';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink, useLocation, useNavigate } from 'react-router-dom';
import { useCart } from '../../contexts/CartContext';
import { useSessionAuth } from '../../contexts/SessionAuthContext';
import {
  useUserProfileContext,
  UserType,
} from '../../contexts/UserProfileContext';
import { PERSONA_HEADER_COLORS } from '../../constants/personaTheme';
import LoginHeaderButton from '../auth/LoginHeaderButton';
import {
  APP_SIGN_IN_PATH,
  APP_SIGN_UP_PATH,
  appHref,
  getSiteHostRole,
  marketingHref,
} from '../../utils/siteHosts';
import SignupHeaderButton from '../auth/SignupHeaderButton';
import LogoutButton from '../auth/LogoutButton';
import LanguageSwitcher from '../common/LanguageSwitcher';
import Logo from '../common/Logo';
import MobileBalanceChip from '../common/MobileBalanceChip';
import PersonaSwitchOverlay from '../common/PersonaSwitchOverlay';
import UserBalanceSummary from '../common/UserBalanceSummary';
import UserRatingSummary from '../common/UserRatingSummary';
import { MarketSelector } from '../market/MarketSelector';
import { HeaderSearchPopover } from './HeaderSearchPopover';
import { useBusinessDashboardModules } from '../../hooks/useBusinessDashboardModules';
import { useBlogHasArticles } from '../../hooks/useBlog';
import type { MarketStatesCatalog } from '../../types/market';
import { brandTokens } from '../../theme/brandTokens';
import { DELEGATION_PERMISSIONS } from '../../types/delegation';
import { activeBrowseLane, BROWSE_LANES } from '../../utils/browseMarketLanes';
import {
  SITE_EVENT_ASSISTANT_LAUNCHER_IMPRESSION,
  SITE_EVENT_ASSISTANT_LAUNCHER_TAP,
} from '../../hooks/useTrackSiteEvent';
import { RendaCharacter } from '../assistant/RendaCharacter';
import {
  HeaderAssistantEntry,
  assistantScreenName,
} from '../assistant/assistantLauncherRoutes';
import { claimImpression } from '../assistant/launcherStorage';
import { useAssistantLauncherAnalytics } from '../assistant/useAssistantLauncherAnalytics';
import { buildAssistantContextFromPath } from '../../utils/buildAssistantContext';

function catalogContextFromPath(pathname: string): MarketStatesCatalog {
  if (pathname.startsWith('/rentals')) return 'rentals';
  if (
    pathname.startsWith('/items') ||
    pathname.startsWith('/foods') ||
    pathname.startsWith('/exports') ||
    pathname.startsWith('/stores') ||
    pathname.startsWith('/collections') ||
    pathname.startsWith('/store') ||
    pathname.startsWith('/deals')
  ) {
    return 'inventory';
  }
  return 'all';
}

export interface HeaderProps {
  /**
   * Assistant button treatment: `character` (and legacy `icon`) = shared Renda blob,
   * `hidden` where the floating launcher shows or on /assistant, `pending` = slot
   * kept but invisible while client flags resolve (no icon flash before the launcher).
   */
  assistantEntry?: HeaderAssistantEntry;
}

/** Router link, or a plain anchor when the target is on the other host. */
function navLinkProps(path: string) {
  return /^https?:\/\//.test(path)
    ? { component: 'a' as const, href: path }
    : { component: RouterLink, to: path };
}

const Header: React.FC<HeaderProps> = ({ assistantEntry = 'character' }) => {
  const {
    isAuthenticated: hasSession,
    isSessionReady,
    user,
    logout,
  } = useSessionAuth();
  const trackAssistantEntry = useAssistantLauncherAnalytics(hasSession);
  // The marketing host never reads the session: it always shows the guest header.
  const onMarketingHost = getSiteHostRole() === 'marketing';
  const isAuthenticated =
    !onMarketingHost && (hasSession || !isSessionReady);
  const showBlogLink = useBlogHasArticles();
  const {
    userType,
    profile,
    personas,
    setActivePersona,
    setActiveContext,
    refetch,
    refetchAccounts,
    isDelegationContext,
    activeDelegation,
    delegations,
  } = useUserProfileContext();
  const { hasAdminAccess } = useBusinessDashboardModules({
    aggregates: null,
    isRentalFocused: false,
  });
  const { enqueueSnackbar } = useSnackbar();
  const { t } = useTranslation();

  const personaLabel = (p: UserType) => {
    switch (p) {
      case 'client':
        return t('persona.client', 'Client');
      case 'agent':
        return t('persona.agent', 'Agent');
      case 'business':
        return t('persona.business', 'Business');
      default:
        return p;
    }
  };
  const { getCartItemCount } = useCart();
  const theme = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const assistantScreen = assistantScreenName(location.pathname);
  useEffect(() => {
    if (assistantEntry !== 'character') return;
    if (claimImpression(`header_icon:${assistantScreen}`)) {
      trackAssistantEntry(SITE_EVENT_ASSISTANT_LAUNCHER_IMPRESSION, {
        screen: assistantScreen,
        variant: 'header_icon',
        motion: 'reduced',
      });
    }
  }, [assistantEntry, assistantScreen, trackAssistantEntry]);
  const onAssistantHeaderTap = useCallback(() => {
    trackAssistantEntry(SITE_EVENT_ASSISTANT_LAUNCHER_TAP, {
      screen: assistantScreen,
      variant: 'header_icon',
      entry: 'header_icon',
    });
    // Navigate with context if on a contextual screen
    const context = buildAssistantContextFromPath(location.pathname);
    navigate('/assistant', context ? { state: { context } } : undefined);
  }, [trackAssistantEntry, assistantScreen, location.pathname, navigate]);
  // Guest desktop has a toolbar and a separate navigation row below it,
  // collapsing to the drawer below lg (1200px).
  // Authenticated nav has 2–3 short items — md (900px) is fine.
  const guestMobileBreakpoint = theme.breakpoints.down('lg');
  const authMobileBreakpoint = theme.breakpoints.down('md');
  const isMobile = useMediaQuery(isAuthenticated ? authMobileBreakpoint : guestMobileBreakpoint);
  const isGuestDesktop = !isMobile && !isAuthenticated;
  const marketCatalogContext = catalogContextFromPath(location.pathname);
  const marketLane = activeBrowseLane(location.pathname, marketCatalogContext);

  const personaHeader = useMemo(() => {
    if (isAuthenticated && isDelegationContext) {
      return {
        backgroundColor: brandTokens.secondary.main,
        navActiveUnderline: brandTokens.tint.secondaryStrong,
      };
    }
    if (!isAuthenticated || userType == null) {
      return {
        backgroundColor: theme.palette.primary.dark,
        navActiveUnderline: brandTokens.tint.primaryStrong,
      };
    }
    switch (userType) {
      case 'client':
      case 'agent':
      case 'business': {
        const c = PERSONA_HEADER_COLORS[userType];
        return {
          backgroundColor: c.main,
          navActiveUnderline: c.navUnderline,
        };
      }
      default:
        return {
          backgroundColor: theme.palette.primary.dark,
          navActiveUnderline: brandTokens.tint.primaryStrong,
        };
    }
  }, [isAuthenticated, userType, theme.palette.primary.dark, isDelegationContext]);

  // State for mobile drawer, user menu, and submenu
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenuAnchor, setUserMenuAnchor] = useState<null | HTMLElement>(
    null
  );
  const [submenuAnchor, setSubmenuAnchor] = useState<null | HTMLElement>(null);
  const [personaSwitching, setPersonaSwitching] = useState(false);
  const [switchingToLabel, setSwitchingToLabel] = useState('');

  const handlePersonaSwitch = useCallback(
    async (p: UserType, label: string) => {
      setSwitchingToLabel(label);
      setPersonaSwitching(true);
      try {
        await setActivePersona(p);
        await refetch();
        await refetchAccounts();
        window.location.assign(`${window.location.origin}/dashboard`);
      } catch (error: unknown) {
        console.error('Persona switch failed:', error);
        enqueueSnackbar(
          t(
            'persona.switchError',
            'Could not switch persona. Please try again.'
          ),
          { variant: 'error' }
        );
        setPersonaSwitching(false);
      }
    },
    [setActivePersona, refetch, refetchAccounts, enqueueSnackbar, t]
  );

  const handleDelegationSwitch = useCallback(
    async (delegationId: string, label: string) => {
      setSwitchingToLabel(label);
      setPersonaSwitching(true);
      try {
        await setActiveContext({ kind: 'delegation', delegationId });
        await refetch();
        window.location.assign(`${window.location.origin}/delegate/orders`);
      } catch (error: unknown) {
        console.error('Delegation switch failed:', error);
        enqueueSnackbar(
          t(
            'persona.switchError',
            'Could not switch persona. Please try again.'
          ),
          { variant: 'error' }
        );
        setPersonaSwitching(false);
      }
    },
    [setActiveContext, refetch, enqueueSnackbar, t]
  );

  const handleDrawerToggle = () => {
    setMobileOpen(!mobileOpen);
  };

  const handleUserMenuOpen = (event: React.MouseEvent<HTMLElement>) => {
    setUserMenuAnchor(event.currentTarget);
  };

  const handleUserMenuClose = () => {
    setUserMenuAnchor(null);
  };

  const handleSubmenuOpen = (event: React.MouseEvent<HTMLElement>) => {
    setSubmenuAnchor(event.currentTarget);
  };

  const handleSubmenuClose = () => {
    setSubmenuAnchor(null);
  };

  const isActiveRoute = (path: string) => {
    return location.pathname === path;
  };

  const getGuestBrowseItems = () =>
    BROWSE_LANES.map((lane) => ({
      label: t(lane.labelKey, lane.labelDefault),
      path: lane.path,
      icon: lane.icon,
    }));

  const getGuestUtilityItems = () => [
    { label: t('nav.forBusiness', 'For Business'), path: '/for-business', icon: <Dashboard /> },
    { label: t('nav.pricing', 'Pricing'), path: '/pricing', icon: <Dashboard /> },
    { label: t('nav.becomeAgent', 'Become an Agent'), path: '/become-a-delivery-agent', icon: <Assignment /> },
    { label: t('footer.about', 'About Us'), path: '/about', icon: <InfoOutlined /> },
    ...(showBlogLink
      ? [{ label: t('nav.blog', 'Blog'), path: '/blog', icon: <Article /> }]
      : []),
  ];

  const getMainNavigationItems = () => {
    if (!isAuthenticated) {
      return [...getGuestBrowseItems(), ...getGuestUtilityItems()];
    }

    if (isDelegationContext) {
      const canManage = activeDelegation?.permissions?.includes(
        DELEGATION_PERMISSIONS.ORDERS_MANAGE
      );
      return [
        {
          label: t('common.orders', 'Orders'),
          path: '/delegate/orders',
          icon: <Assignment />,
        },
        ...(canManage
          ? [
              {
                label: t('business.failedDeliveries.title', 'Failed deliveries'),
                path: '/delegate/failed-deliveries',
                icon: <Assignment />,
              },
              {
                label: t('business.failedPickups.title', 'Failed pickups'),
                path: '/delegate/failed-pickups',
                icon: <Assignment />,
              },
            ]
          : []),
      ];
    }

    // For authenticated users, show different navigation based on user type
    if (userType === 'client') {
      return [
        ...getGuestBrowseItems(),
        { label: t('common.orders', 'Orders'), path: '/orders', icon: <Assignment /> },
      ];
    }

    if (userType === 'agent') {
      // Home + one Orders menu (active, available to claim, history).
      return [
        {
          label: t('common.dashboard', 'Dashboard'),
          path: '/open-orders',
          icon: <Dashboard />,
        },
        {
          label: t('agent.ordersHub.title', 'Orders'),
          path: '/orders',
          icon: <Assignment />,
        },
      ];
    }

    // For business users, show dashboard
    return [
      { label: t('common.dashboard', 'Dashboard'), path: '/app', icon: <Dashboard /> },
      { label: t('common.orders', 'Orders'), path: '/orders', icon: <Assignment /> },
    ];
  };

  const getSubmenuItems = () => {
    if (!isAuthenticated || isDelegationContext) {
      return [];
    }

    const submenuItems = [];

    // Add role-specific navigation
    if (userType === 'business') {
      submenuItems.push(
        { label: t('common.items', 'Items'), path: '/business/items', icon: <Assignment /> },
        {
          label: t('business.integrations.title', 'Integrations'),
          path: '/business/integrations',
          icon: <Assignment />,
        },
        {
          label: t('business.dashboard.rentalsTitle', 'Rentals'),
          path: '/business/rentals/catalog',
          icon: <Assignment />,
        },
        {
          label: t('business.locations.navLabel', 'Locations'),
          path: '/business/locations',
          icon: <Assignment />,
        },
        {
          label: t('locationPicker.settingsTitle', 'Location settings'),
          path: '/business/location-settings',
          icon: <Assignment />,
        },
        {
          label: t('delegation.team.title', 'Team'),
          path: '/business/team',
          icon: <Assignment />,
        },
        {
          label: t('exportOrders.nav.business', 'Export orders'),
          path: '/business/export-orders',
          icon: <Assignment />,
        },
        { label: t('common.documents', 'Documents'), path: '/documents', icon: <Description /> },
        { label: t('common.messages', 'Messages'), path: '/messages', icon: <Assignment /> }
      );
    } else if (userType === 'client') {
      submenuItems.push(
        {
          label: t('rentals.myRequests', 'My rental requests'),
          path: '/rentals/requests',
          icon: <Assignment />,
        },
        {
          label: t('productInterest.clientTitle', 'My interest requests'),
          path: '/product-interest',
          icon: <Assignment />,
        },
        {
          label: t('exportOrders.nav.client', 'My export orders'),
          path: '/export-orders',
          icon: <Assignment />,
        },
        { label: t('common.documents', 'Documents'), path: '/documents', icon: <Description /> },
        { label: t('common.messages', 'Messages'), path: '/messages', icon: <Assignment /> }
      );
    } else if (userType === 'agent') {
      submenuItems.push(
        {
          label: t('dedicatedAgents.agent.myStores', 'My stores'),
          path: '/agent/dedicated-assignments',
          icon: <Assignment />,
        },
        {
          label: t('exportOrders.nav.agent', 'Export orders'),
          path: '/agent/export-orders',
          icon: <Assignment />,
        },
        { label: t('common.documents', 'Documents'), path: '/documents', icon: <Description /> },
        { label: t('common.messages', 'Messages'), path: '/messages', icon: <Assignment /> }
      );
    }

    return submenuItems;
  };

  const getAllNavigationItems = () => {
    return [...getMainNavigationItems(), ...getSubmenuItems()];
  };

  const getUserInitials = () => {
    if (user?.first_name || user?.last_name) {
      const firstName = user.first_name || '';
      const lastName = user.last_name || '';
      return (firstName + lastName)
        .split('')
        .filter((char: string) => char !== ' ')
        .slice(0, 2)
        .join('')
        .toUpperCase();
    }
    return user?.email?.[0]?.toUpperCase() || 'U';
  };

  const getUserDisplayName = () => {
    if (isDelegationContext && activeDelegation) {
      return `${activeDelegation.locationName} · ${activeDelegation.businessName}`;
    }
    if (profile?.business?.name) {
      return profile.business.name;
    }
    if (profile?.first_name && profile?.last_name) {
      return `${profile.first_name} ${profile.last_name}`;
    }
    return (
      `${user?.first_name || ''} ${user?.last_name || ''}`.trim() ||
      user?.email ||
      'User'
    );
  };

  type NavItem = { label: string; path: string; icon: React.ReactElement };

  const DrawerNavItem = ({ item }: { item: NavItem }) => (
    <ListItem disablePadding>
      <ListItemButton
        {...navLinkProps(item.path)}
        onClick={handleDrawerToggle}
        selected={isActiveRoute(item.path)}
        sx={{
          borderRadius: 1,
          mx: 1,
          mb: 0.5,
          '&.Mui-selected': {
            backgroundColor: alpha(personaHeader.backgroundColor, 0.92),
            color: 'white',
            '&:hover': {
              backgroundColor: alpha(personaHeader.backgroundColor, 1),
            },
          },
        }}
      >
        <ListItemIcon sx={{ color: 'inherit', minWidth: 40 }}>
          {item.icon}
        </ListItemIcon>
        <ListItemText primary={item.label} />
      </ListItemButton>
    </ListItem>
  );

  const NavigationButton = ({
    item,
    showIcon = true,
  }: {
    item: NavItem;
    showIcon?: boolean;
  }) => (
    <Button
      {...navLinkProps(item.path)}
      startIcon={showIcon ? item.icon : undefined}
      sx={{
        color: '#ffffff',
        textTransform: 'none',
        fontWeight: 400,
        fontSize: '0.875rem',
        fontFamily:
          'inherit',
        px: { md: 1.5, lg: 2 },
        py: 1,
        minWidth: 'auto',
        borderRadius: 0,
        transition: 'color 0.2s ease-in-out',
        whiteSpace: 'nowrap',
        '&:hover': {
          color: '#ffffff',
          backgroundColor: 'rgba(255, 255, 255, 0.08)',
        },
        '&:after': {
          content: '""',
          position: 'absolute',
          bottom: 0,
          left: '50%',
          transform: 'translateX(-50%)',
          width: isActiveRoute(item.path) ? '100%' : '0%',
          height: '2px',
          backgroundColor: personaHeader.navActiveUnderline,
          transition: 'width 0.3s ease-in-out',
        },
        position: 'relative',
        '&:hover:after': {
          width: '100%',
        },
      }}
    >
      {item.label}
    </Button>
  );

  const MobileDrawer = () => (
    <Drawer
      variant="temporary"
      anchor="right"
      open={mobileOpen}
      onClose={handleDrawerToggle}
      ModalProps={{
        keepMounted: true, // Better open performance on mobile.
      }}
      sx={{
        display: { xs: 'block', [isAuthenticated ? 'md' : 'lg']: 'none' },
        '& .MuiDrawer-paper': {
          boxSizing: 'border-box',
          width: 280,
          backgroundColor: theme.palette.background.paper,
        },
      }}
    >
      <Box sx={{ p: 2, borderBottom: 1, borderColor: 'divider' }}>
        <Logo variant="compact" color="primary" size="medium" />
      </Box>

      <List sx={{ pt: 1 }}>
        {(isAuthenticated
          ? getAllNavigationItems()
          : getGuestBrowseItems()
        ).map((item) => (
          <DrawerNavItem key={item.path} item={item} />
        ))}
        {!isAuthenticated && (
          <>
            <Divider sx={{ my: 1.5 }} />
            {getGuestUtilityItems().map((item) => (
              <DrawerNavItem key={item.path} item={item} />
            ))}
          </>
        )}

        <Divider sx={{ my: 2 }} />

        {/* User Info Section for Mobile */}
        {isAuthenticated && (
          <>
            <ListItem sx={{ px: 2, py: 1 }}>
              <Box
                component={RouterLink}
                to="/profile"
                onClick={handleDrawerToggle}
                aria-label={t('auth.profile', 'Profile')}
                data-testid="drawer-profile-header"
                sx={{
                  display: 'block',
                  width: '100%',
                  textDecoration: 'none',
                  color: 'inherit',
                }}
              >
                <Box
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 1,
                    mb: 0.5,
                  }}
                >
                  <Avatar
                    src={profile?.profile_picture_url || undefined}
                    sx={{
                      width: 36,
                      height: 36,
                      fontSize: '0.75rem',
                      backgroundColor: brandTokens.primary.main,
                      color: 'white',
                    }}
                  >
                    {getUserInitials()}
                  </Avatar>
                  <Typography
                    variant="subtitle2"
                    fontWeight={600}
                    sx={{
                      wordBreak: 'break-word',
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {getUserDisplayName()}
                  </Typography>
                  {userType === 'business' && profile?.business && (
                    <Chip
                      label={
                        profile.business.is_verified
                          ? 'Verified'
                          : 'Not Verified'
                      }
                      size="small"
                      color={profile.business.is_verified ? 'success' : 'error'}
                      variant="outlined"
                      sx={{
                        fontSize: '0.7rem',
                        height: 20,
                        '& .MuiChip-label': {
                          px: 1,
                        },
                      }}
                    />
                  )}
                </Box>
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ mb: 1 }}
                >
                  {isDelegationContext
                    ? t('delegation.context.accountLabel', 'Location access')
                    : userType
                      ? t('menuTab.modeLabel', 'Mode: {{mode}}', {
                          mode: personaLabel(userType),
                        })
                      : 'User Account'}
                </Typography>
                {/* User Balance for Mobile */}
                {!isDelegationContext && (
                  <UserBalanceSummary compact={true} showIcon={true} />
                )}
              </Box>
            </ListItem>
            <Divider sx={{ my: 1 }} />
          </>
        )}

        <ListItem>
          <MarketSelector
            catalogContext={marketCatalogContext}
            lane={marketLane}
            onSelected={handleDrawerToggle}
          />
        </ListItem>
        <ListItem>
          <LanguageSwitcher />
        </ListItem>

        {isAuthenticated && (
          <>
            <Divider sx={{ my: 2 }} />
            {userType === 'business' && profile?.business && (
              <ListItem disablePadding>
                <ListItemButton
                  component={RouterLink}
                  to="/business/location-settings"
                  onClick={handleDrawerToggle}
                  sx={{ borderRadius: 1, mx: 1 }}
                  data-testid="drawer-location-settings"
                >
                  <ListItemIcon>
                    <Storefront />
                  </ListItemIcon>
                  <ListItemText
                    primary={t(
                      'locationPicker.settingsTitle',
                      'Location settings'
                    )}
                  />
                </ListItemButton>
              </ListItem>
            )}
            {userType === 'client' && (
              <ListItem disablePadding>
                <ListItemButton
                  component={RouterLink}
                  to="/profile/recipients"
                  onClick={handleDrawerToggle}
                  sx={{ borderRadius: 1, mx: 1 }}
                >
                  <ListItemIcon>
                    <People />
                  </ListItemIcon>
                  <ListItemText
                    primary={t('nav.manageRecipients', 'Saved recipients')}
                  />
                </ListItemButton>
              </ListItem>
            )}
            {personas
              .filter((p) => p !== userType || isDelegationContext)
              .map((p) => (
                  <ListItem key={p} disablePadding>
                    <ListItemButton
                      onClick={() => {
                        handleDrawerToggle();
                        void handlePersonaSwitch(p, personaLabel(p));
                      }}
                      sx={{ borderRadius: 1, mx: 1 }}
                    >
                      <ListItemIcon>
                        <SwapHoriz />
                      </ListItemIcon>
                      <ListItemText
                        primary={t('persona.switchTo', 'Switch to {{label}}', {
                          label: personaLabel(p),
                        })}
                      />
                    </ListItemButton>
                  </ListItem>
                ))}
            {delegations
              .filter(
                (d) =>
                  !(isDelegationContext && activeDelegation?.id === d.id)
              )
              .map((d) => (
                <ListItem key={d.id} disablePadding>
                  <ListItemButton
                    onClick={() => {
                      handleDrawerToggle();
                      void handleDelegationSwitch(
                        d.id,
                        `${d.locationName} · ${d.businessName}`
                      );
                    }}
                    sx={{ borderRadius: 1, mx: 1 }}
                  >
                    <ListItemIcon>
                      <SwapHoriz />
                    </ListItemIcon>
                    <ListItemText
                      primary={t(
                        'delegation.context.switchTo',
                        'Switch to {{location}}',
                        { location: d.locationName }
                      )}
                    />
                  </ListItemButton>
                </ListItem>
              ))}
            <DrawerNavItem
              item={{
                label: t('nav.aboutRendasua', 'About Rendasua'),
                path: marketingHref('/'),
                icon: <InfoOutlined />,
              }}
            />
            <ListItem disablePadding>
              <ListItemButton
                onClick={() => {
                  handleDrawerToggle();
                  logout();
                }}
                sx={{ borderRadius: 1, mx: 1 }}
              >
                <ListItemIcon>
                  <Logout />
                </ListItemIcon>
                <ListItemText primary={t('auth.logout', 'Log out')} />
              </ListItemButton>
            </ListItem>
            <Box
              sx={{
                display: 'flex',
                justifyContent: 'center',
                gap: 1,
                px: 2,
                py: 1,
              }}
            >
              <Typography
                component={RouterLink}
                to="/terms"
                onClick={handleDrawerToggle}
                variant="body2"
                color="text.secondary"
              >
                {t('menuTab.footerTerms', 'Terms')}
              </Typography>
              <Typography variant="body2" color="text.disabled">
                ·
              </Typography>
              <Typography
                component={RouterLink}
                to="/privacy"
                onClick={handleDrawerToggle}
                variant="body2"
                color="text.secondary"
              >
                {t('menuTab.footerPrivacy', 'Privacy')}
              </Typography>
            </Box>
          </>
        )}
      </List>
    </Drawer>
  );

  const authenticatedNavigation = (
    <Stack
      direction="row"
      spacing={0}
      sx={{
        flex: 1,
        justifyContent: 'center',
        mx: 2,
        overflow: 'hidden',
      }}
    >
      {getMainNavigationItems().map((item) => (
        <NavigationButton key={item.path} item={item} />
      ))}

      {/* Submenu Button */}
      {getSubmenuItems().length > 0 && (
        <Button
          onClick={handleSubmenuOpen}
          startIcon={<MoreVert />}
          sx={{
            color: '#ffffff',
            textTransform: 'none',
            fontWeight: 400,
            fontSize: '0.875rem',
            fontFamily:
              'inherit',
            px: 2,
            py: 1,
            minWidth: 'auto',
            borderRadius: 0,
            transition: 'color 0.2s ease-in-out',
            '&:hover': {
              color: '#ffffff',
              backgroundColor: 'rgba(255, 255, 255, 0.08)',
            },
          }}
        >
          More
        </Button>
      )}
    </Stack>
  );

  return (
    <>
      <PersonaSwitchOverlay
        open={personaSwitching}
        targetLabel={switchingToLabel}
      />
      <AppBar
        position="sticky"
        elevation={0}
        data-app-chrome="top"
        sx={{
          backgroundColor: personaHeader.backgroundColor,
          transition: 'background-color 0.35s ease',
          borderBottom: '1px solid rgba(255, 255, 255, 0.12)',
          color: '#ffffff',
          '& .MuiToolbar-root': {
            backgroundColor: 'transparent',
          },
        }}
      >
        <Container maxWidth="xl" disableGutters>
          <Toolbar
            disableGutters
            sx={{
              minHeight: { xs: 52, md: 56 },
              px: { xs: 2, md: 4 },
              py: 0.75,
              display: 'flex',
              alignItems: 'center',
              ...(isGuestDesktop ? { gap: 2 } : {}),
            }}
          >
            {/* Logo Section */}
            <Box sx={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>
              <RouterLink to="/" style={{ textDecoration: 'none' }}>
                <Logo variant="compact" color="white" size="small" />
              </RouterLink>
            </Box>

            {/* Authenticated desktop navigation; separate row on smaller marketing viewports. */}
            {!isMobile && isAuthenticated && authenticatedNavigation}

            {/* Right Section */}
            <Stack
              direction="row"
              spacing={isMobile ? 1 : 2}
              alignItems="center"
              {...(isGuestDesktop ? { useFlexGap: true } : {})}
              sx={{
                flexShrink: 0,
                ml: 'auto',
                pl: { xs: 1, md: 2 },
                ...(isGuestDesktop
                  ? {
                      flexShrink: 1,
                      minWidth: 0,
                      pl: 0,
                      justifyContent: 'flex-end',
                      '& > *': { flexShrink: 0 },
                      '& > [data-header-search]': { flexShrink: 100 },
                      '& > [data-header-market]': { flexShrink: 1, minWidth: 0 },
                    }
                  : {}),
              }}
            >
              {/* XAF balance (view transactions, withdraw) - client/agent only; mobile + desktop */}
              {isAuthenticated &&
                (userType === 'client' || userType === 'agent') && (
                  <MobileBalanceChip inverted />
                )}

              {/* User Balance - business only, desktop; navigates to profile */}
              {isAuthenticated &&
                userType === 'business' && (
                  <Box sx={{ display: { xs: 'none', sm: 'block' } }}>
                    <UserBalanceSummary compact={true} showIcon={false} inverted />
                  </Box>
                )}

              <MarketSelector
                catalogContext={marketCatalogContext}
                lane={marketLane}
                inverted
                compact={isMobile}
                shrinkable={isGuestDesktop}
              />

              {/* AI Assistant: one entry point at a time (hidden where the launcher shows). */}
              {assistantEntry !== 'hidden' && (
              <IconButton
                size="small"
                onClick={onAssistantHeaderTap}
                data-assistant-entry={assistantEntry}
                aria-label={
                  userType === 'business'
                    ? t('assistant.businessHeaderLabel', 'Ask about your store.')
                    : t('assistant.headerLabel', 'Ask Rendasua assistant')
                }
                // `pending` (client/guest while flags resolve, ≤ 3 s): keep the slot so
                // nothing shifts, but don't flash an icon the flag may be about to hide.
                {...(assistantEntry === 'pending'
                  ? { 'aria-hidden': true, tabIndex: -1 }
                  : {})}
                sx={{
                  visibility: assistantEntry === 'pending' ? 'hidden' : undefined,
                  color: '#ffffff',
                  padding: '10px',
                  minWidth: 44,
                  minHeight: 44,
                  borderRadius: '50%',
                  border: '1.5px solid rgba(255, 255, 255, 0.3)',
                  '&:hover': {
                    backgroundColor: 'rgba(255, 255, 255, 0.08)',
                    borderColor: 'rgba(255, 255, 255, 0.5)',
                  },
                }}
              >
                <RendaCharacter
                  size={36}
                  surface="header"
                  state="idle"
                  style={{ margin: -4 }}
                />
              </IconButton>
              )}

              {/* Language Switcher - desktop only; mobile: in hamburger menu */}
              {!isMobile && <LanguageSwitcher inverted />}

              {(userType === 'client' || !isAuthenticated) && (
                <HeaderSearchPopover shrinkable={isGuestDesktop} />
              )}

              {/* Favorites + Cart - clients */}
              {isAuthenticated && userType === 'client' && (
                <IconButton
                  onClick={() => navigate('/likes')}
                  size="small"
                  aria-label={t('items.likes.title', 'Your favorites')}
                  sx={{
                    color: '#ffffff',
                    padding: '6px',
                    '&:hover': {
                      backgroundColor: 'rgba(255, 255, 255, 0.08)',
                    },
                  }}
                >
                  <FavoriteBorder />
                </IconButton>
              )}
              {isAuthenticated && userType === 'client' && (
                <IconButton
                  onClick={() => navigate('/following')}
                  size="small"
                  aria-label={t('client.following.title', 'Following')}
                  sx={{
                    color: '#ffffff',
                    padding: '6px',
                    '&:hover': { backgroundColor: 'rgba(255, 255, 255, 0.08)' },
                  }}
                >
                  <Storefront />
                </IconButton>
              )}
              {isAuthenticated && userType === 'client' && (
                <IconButton
                  onClick={() => navigate('/cart')}
                  size="small"
                  sx={{
                    color: '#ffffff',
                    padding: '6px',
                    '&:hover': {
                      backgroundColor: 'rgba(255, 255, 255, 0.08)',
                    },
                  }}
                >
                  <Badge badgeContent={getCartItemCount()} color="secondary">
                    <ShoppingCart />
                  </Badge>
                </IconButton>
              )}

              {isAuthenticated ? (
                <>
                  {/* User Menu */}
                  <IconButton
                    onClick={handleUserMenuOpen}
                    size="small"
                    sx={{
                      color: '#ffffff',
                      padding: '6px',
                      '&:hover': {
                        backgroundColor: 'rgba(255, 255, 255, 0.08)',
                      },
                    }}
                  >
                    <Avatar
                      src={profile?.profile_picture_url || undefined}
                      sx={{
                        width: 28,
                        height: 28,
                        fontSize: '0.75rem',
                        backgroundColor: brandTokens.primary.main,
                        color: 'white',
                        fontFamily:
                          'inherit',
                      }}
                    >
                      {getUserInitials()}
                    </Avatar>
                  </IconButton>

                  <MenuComponent
                    anchorEl={userMenuAnchor}
                    open={Boolean(userMenuAnchor)}
                    onClose={handleUserMenuClose}
                    PaperProps={{
                      sx: {
                        mt: 1,
                        minWidth: 200,
                        borderRadius: 2,
                        boxShadow: '0 8px 32px rgba(0,0,0,0.12)',
                      },
                    }}
                  >
                    <Box
                      component={RouterLink}
                      to="/profile"
                      onClick={handleUserMenuClose}
                      aria-label={t('auth.profile', 'Profile')}
                      data-testid="account-menu-profile-header"
                      sx={{
                        display: 'block',
                        px: 2,
                        py: 1.5,
                        borderBottom: 1,
                        borderColor: 'divider',
                        textDecoration: 'none',
                        color: 'inherit',
                        '&:hover': { bgcolor: 'action.hover' },
                      }}
                    >
                      <Box
                        sx={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 1,
                          mb: 0.5,
                        }}
                      >
                        <Avatar
                          src={profile?.profile_picture_url || undefined}
                          sx={{
                            width: 32,
                            height: 32,
                            fontSize: '0.75rem',
                            backgroundColor: brandTokens.primary.main,
                            color: 'white',
                          }}
                        >
                          {getUserInitials()}
                        </Avatar>
                        <Typography variant="subtitle2" fontWeight={600}>
                          {getUserDisplayName()}
                        </Typography>
                        {userType === 'business' && profile?.business && (
                          <Chip
                            label={
                              profile.business.is_verified
                                ? 'Verified'
                                : 'Not Verified'
                            }
                            size="small"
                            color={
                              profile.business.is_verified ? 'success' : 'error'
                            }
                            variant="outlined"
                            sx={{
                              fontSize: '0.7rem',
                              height: 20,
                              '& .MuiChip-label': {
                                px: 1,
                              },
                            }}
                          />
                        )}
                      </Box>
                      <Typography variant="caption" color="text.secondary">
                        {isDelegationContext
                          ? t('delegation.context.accountLabel', 'Location access')
                          : userType
                            ? t('menuTab.modeLabel', 'Mode: {{mode}}', {
                                mode: personaLabel(userType),
                              })
                            : 'User Account'}
                      </Typography>
                      {userType === 'agent' && profile?.agent?.id && (
                        <Box sx={{ mt: 0.5 }}>
                          <UserRatingSummary
                            entityType="agent"
                            entityId={profile.agent.id}
                          />
                        </Box>
                      )}
                      {userType === 'client' && profile?.client?.id && (
                        <Box sx={{ mt: 0.5 }}>
                          <UserRatingSummary
                            entityType="client"
                            entityId={profile.client.id}
                          />
                        </Box>
                      )}
                    </Box>

                    {userType === 'business' && profile?.business && (
                      <MenuItem
                        component={RouterLink}
                        to="/business/location-settings"
                        onClick={handleUserMenuClose}
                        sx={{ py: 1.5 }}
                        data-testid="account-menu-location-settings"
                      >
                        <ListItemIcon>
                          <Storefront fontSize="small" />
                        </ListItemIcon>
                        {t('locationPicker.settingsTitle', 'Location settings')}
                      </MenuItem>
                    )}

                    {userType === 'client' && (
                      <MenuItem
                        component={RouterLink}
                        to="/profile/recipients"
                        onClick={handleUserMenuClose}
                        sx={{ py: 1.5 }}
                      >
                        <ListItemIcon>
                          <People fontSize="small" />
                        </ListItemIcon>
                        {t('nav.manageRecipients', 'Saved recipients')}
                      </MenuItem>
                    )}

                    <MenuItem
                      component={RouterLink}
                      to="/documents"
                      onClick={handleUserMenuClose}
                      sx={{ py: 1.5 }}
                    >
                      <ListItemIcon>
                        <Description fontSize="small" />
                      </ListItemIcon>
                      {t('common.documents', 'Documents')}
                    </MenuItem>

                    {hasAdminAccess ? (
                      <MenuItem
                        component={RouterLink}
                        to="/business/dashboard/admin"
                        onClick={handleUserMenuClose}
                        sx={{ py: 1.5 }}
                      >
                        <ListItemIcon>
                          <Dashboard fontSize="small" />
                        </ListItemIcon>
                        {t('business.dashboard.adminMenuTitle', 'Admin tools')}
                      </MenuItem>
                    ) : null}

                    {personas.length > 1 &&
                      personas
                        .filter((p) => p !== userType || isDelegationContext)
                        .map((p) => (
                          <MenuItem
                            key={p}
                            onClick={() => {
                              handleUserMenuClose();
                              void handlePersonaSwitch(p, personaLabel(p));
                            }}
                            sx={{ py: 1.5 }}
                          >
                            <ListItemIcon>
                              <SwapHoriz fontSize="small" />
                            </ListItemIcon>
                            {t('persona.switchTo', 'Switch to {{label}}', {
                              label: personaLabel(p),
                            })}
                          </MenuItem>
                        ))}

                    {delegations
                      .filter(
                        (d) =>
                          !(
                            isDelegationContext &&
                            activeDelegation?.id === d.id
                          )
                      )
                      .map((d) => (
                        <MenuItem
                          key={d.id}
                          onClick={() => {
                            handleUserMenuClose();
                            void handleDelegationSwitch(
                              d.id,
                              `${d.locationName} · ${d.businessName}`
                            );
                          }}
                          sx={{ py: 1.5 }}
                        >
                          <ListItemIcon>
                            <SwapHoriz fontSize="small" />
                          </ListItemIcon>
                          {t(
                            'delegation.context.switchTo',
                            'Switch to {{location}}',
                            { location: d.locationName }
                          )}
                        </MenuItem>
                      ))}

                    <Divider />

                    <Box
                      sx={{
                        display: 'flex',
                        justifyContent: 'center',
                        gap: 1,
                        px: 2,
                        py: 1,
                      }}
                    >
                      <Typography
                        component={RouterLink}
                        to="/terms"
                        onClick={handleUserMenuClose}
                        variant="body2"
                        color="text.secondary"
                      >
                        {t('menuTab.footerTerms', 'Terms')}
                      </Typography>
                      <Typography variant="body2" color="text.disabled">
                        ·
                      </Typography>
                      <Typography
                        component={RouterLink}
                        to="/privacy"
                        onClick={handleUserMenuClose}
                        variant="body2"
                        color="text.secondary"
                      >
                        {t('menuTab.footerPrivacy', 'Privacy')}
                      </Typography>
                    </Box>


                    <MenuItem
                      {...navLinkProps(marketingHref('/'))}
                      onClick={handleUserMenuClose}
                      sx={{ py: 1.5 }}
                    >
                      <ListItemIcon>
                        <InfoOutlined fontSize="small" />
                      </ListItemIcon>
                      {t('nav.aboutRendasua', 'About Rendasua')}
                    </MenuItem>

                    <MenuItem onClick={handleUserMenuClose}>
                      <LogoutButton />
                    </MenuItem>
                  </MenuComponent>

                  {/* Submenu */}
                  <MenuComponent
                    anchorEl={submenuAnchor}
                    open={Boolean(submenuAnchor)}
                    onClose={handleSubmenuClose}
                    PaperProps={{
                      sx: {
                        mt: 1,
                        minWidth: 200,
                        borderRadius: 2,
                        boxShadow: '0 8px 32px rgba(0,0,0,0.12)',
                      },
                    }}
                  >
                    {getSubmenuItems().map((item) => (
                      <MenuItem
                        key={item.path}
                        component={RouterLink}
                        to={item.path}
                        onClick={handleSubmenuClose}
                        sx={{ py: 1.5 }}
                      >
                        <ListItemIcon>{item.icon}</ListItemIcon>
                        {item.label}
                      </MenuItem>
                    ))}
                  </MenuComponent>
                </>
              ) : (
                <Stack
                  direction="row"
                  spacing={isMobile ? 1 : 1.5}
                  alignItems="center"
                  sx={{ flexShrink: 0 }}
                >
                  {!isMobile && (
                    <Button
                      component="a"
                      href="https://apps.apple.com/ca/app/rendasua/id6760085423"
                      target="_blank"
                      rel="noopener noreferrer"
                      size="small"
                      sx={{
                        color: '#fff',
                        bgcolor: 'rgba(255,255,255,0.15)',
                        border: '1px solid rgba(255,255,255,0.25)',
                        borderRadius: 2,
                        fontWeight: 600,
                        fontSize: '0.78rem',
                        px: 2,
                        py: 0.75,
                        textTransform: 'none',
                        '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' },
                      }}
                    >
                      {t('nav.downloadApp', 'Download App')}
                    </Button>
                  )}
                  {onMarketingHost ? (
                    <>
                      <Button
                        component="a"
                        href={appHref(APP_SIGN_UP_PATH)}
                        variant="outlined"
                        size={isMobile ? 'small' : 'medium'}
                        data-testid="marketing-header-signup"
                        sx={{
                          color: '#ffffff',
                          borderColor: 'rgba(255,255,255,0.8)',
                          borderRadius: 0,
                          px: isMobile ? { xs: 0.75, sm: 1 } : { xs: 2, sm: 3 },
                          py: isMobile ? 0.5 : 1,
                          fontSize: isMobile ? '0.75rem' : '1rem',
                          fontWeight: 600,
                          lineHeight: 1.2,
                          textTransform: 'none',
                          whiteSpace: 'nowrap',
                          '&:hover': {
                            borderColor: '#ffffff',
                            backgroundColor: 'rgba(255,255,255,0.08)',
                          },
                        }}
                      >
                        {t('nav.createAccount', 'Sign up')}
                      </Button>
                      <Button
                        component="a"
                        href={appHref(APP_SIGN_IN_PATH)}
                        variant="text"
                        size="medium"
                        data-testid="marketing-header-signin"
                        sx={{
                          color: 'rgba(255,255,255,0.92)',
                          borderRadius: 0,
                          px: { xs: 1.25, sm: 1.5 },
                          py: 0.75,
                          fontSize: isMobile ? '0.85rem' : '0.95rem',
                          fontWeight: 600,
                          textTransform: 'none',
                          whiteSpace: 'nowrap',
                          '&:hover': {
                            backgroundColor: 'rgba(255,255,255,0.08)',
                            textDecoration: 'underline',
                            textUnderlineOffset: '3px',
                          },
                        }}
                      >
                        {t('auth.signIn', 'Sign In')}
                      </Button>
                    </>
                  ) : (
                    <>
                      <SignupHeaderButton inverted compact={isMobile} />
                      <LoginHeaderButton inverted compact={isMobile} />
                    </>
                  )}
                </Stack>
              )}

              {/* Mobile Menu Button */}
              {isMobile && (
                <IconButton
                  onClick={handleDrawerToggle}
                  size="small"
                  sx={{
                    color: '#ffffff',
                    padding: '8px',
                    '&:hover': {
                      backgroundColor: 'rgba(255, 255, 255, 0.08)',
                    },
                  }}
                >
                  <Menu fontSize="small" />
                </IconButton>
              )}
            </Stack>
          </Toolbar>
          {isGuestDesktop && (
            <Toolbar
              disableGutters
              sx={{
                minHeight: { xs: 40, md: 42 },
                px: { xs: 2, md: 4 },
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 1,
                borderTop: '1px solid rgba(255, 255, 255, 0.12)',
                backgroundColor: 'rgba(0, 0, 0, 0.15)',
              }}
            >
              <Stack
                direction="row"
                useFlexGap
                alignItems="center"
                sx={{ flexShrink: 0, flexWrap: 'wrap' }}
              >
                {getGuestUtilityItems().map((item) => (
                  <NavigationButton key={item.path} item={item} showIcon={false} />
                ))}
              </Stack>
              <Stack
                direction="row"
                useFlexGap
                spacing={1.5}
                alignItems="center"
                sx={{ flexShrink: 0, flexWrap: 'wrap' }}
              >
                {getGuestBrowseItems().map((item) => (
                  <NavigationButton key={item.path} item={item} />
                ))}
              </Stack>
            </Toolbar>
          )}
        </Container>
      </AppBar>

      {/* Mobile Navigation Drawer */}
      <MobileDrawer />
    </>
  );
};

export default Header;
