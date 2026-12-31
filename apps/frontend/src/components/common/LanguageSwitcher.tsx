import { Language } from '@mui/icons-material';
import { Box, Button, Menu, MenuItem, Typography } from '@mui/material';
import React, { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '../../hooks/useApiClient';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import { brandTokens } from '../../theme/brandTokens';

interface LanguageSwitcherProps {
  /** Use light colors for use on a dark header */
  inverted?: boolean;
  /** Mild emphasis on the first welcome screen. */
  emphasized?: boolean;
  onLanguageChange?: (from: string, to: string) => void;
}

const LanguageSwitcher: React.FC<LanguageSwitcherProps> = ({ inverted, emphasized = false, onLanguageChange }) => {
  const { i18n } = useTranslation();
  const apiClient = useApiClient();
  const { profile, refetch } = useUserProfileContext();
  const [anchorEl, setAnchorEl] = React.useState<null | HTMLElement>(null);

  const handleClick = (event: React.MouseEvent<HTMLElement>) => {
    setAnchorEl(event.currentTarget);
  };

  const handleClose = () => {
    setAnchorEl(null);
  };

  const changeLanguage = useCallback(
    async (lng: string) => {
      onLanguageChange?.(i18n.language, lng);
      i18n.changeLanguage(lng);
      handleClose();
      if (apiClient && profile && (lng === 'en' || lng === 'fr')) {
        try {
          await apiClient.post('/users/me/update', {
            firstName: profile.first_name,
            lastName: profile.last_name,
            phoneNumber: profile.phone_number,
            preferredLanguage: lng as 'en' | 'fr',
          });
          await refetch();
        } catch {
          // Keep UI language change even if save fails
        }
      }
    },
    [i18n, apiClient, profile, refetch, onLanguageChange]
  );

  const getCurrentLanguageName = () => {
    const lng = i18n.language?.split('-')[0];
    switch (lng) {
      case 'en':
        return 'English';
      case 'fr':
      default:
        return 'Français';
    }
  };

  return (
    <Box>
      <Button
        onClick={handleClick}
        data-emphasized={emphasized ? 'true' : undefined}
        startIcon={<Language />}
        sx={{
          color: inverted
            ? brandTokens.primary.contrastText
            : brandTokens.primary.main,
          textTransform: 'none',
          px: 1.5,
          minWidth: 0,
          ...(emphasized
            ? {
                border: '2px solid #F5B91E',
                borderRadius: 999,
                backgroundColor: 'rgba(245, 185, 30, 0.12)',
              }
            : {}),
          '&:hover': {
            backgroundColor: inverted ? 'rgba(255, 255, 255, 0.08)' : 'rgba(30, 64, 175, 0.1)',
          },
        }}
      >
        <Typography
          variant="body2"
          sx={{
            color: inverted
            ? brandTokens.primary.contrastText
            : brandTokens.primary.main,
            fontWeight: emphasized ? 700 : 500,
          }}
        >
          {getCurrentLanguageName()}
        </Typography>
      </Button>
      <Menu
        anchorEl={anchorEl}
        open={Boolean(anchorEl)}
        onClose={handleClose}
        anchorOrigin={{
          vertical: 'bottom',
          horizontal: 'right',
        }}
        transformOrigin={{
          vertical: 'top',
          horizontal: 'right',
        }}
      >
        <MenuItem onClick={() => changeLanguage('en')}>English</MenuItem>
        <MenuItem onClick={() => changeLanguage('fr')}>Français</MenuItem>
      </Menu>
    </Box>
  );
};

export default LanguageSwitcher;
