import {
  Link as LinkIcon,
  PhotoCameraOutlined as PhotoCameraIcon,
} from '@mui/icons-material';
import { Box, Paper, Stack, Typography } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

export interface AddItemMethodChooserProps {
  active: 'photos' | 'url';
  locationId?: string;
}

/**
 * Mockup 1 two-card method chooser ("Add from photos" vs "Import from URL")
 * shared between /business/items/add-from-image and /business/items/add-from-url.
 */
const AddItemMethodChooser: React.FC<AddItemMethodChooserProps> = ({
  active,
  locationId,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const locationQuery = locationId
    ? `?location=${encodeURIComponent(locationId)}`
    : '';

  const options: Array<{
    key: 'photos' | 'url';
    label: string;
    path: string;
    icon: React.ReactNode;
    testId: string;
  }> = [
    {
      key: 'photos',
      label: t('business.urlImport.chooser.fromPhotos', 'Add from photos'),
      path: `/business/items/add-from-image${locationQuery}`,
      icon: <PhotoCameraIcon fontSize="small" />,
      testId: 'add-item-method-photos',
    },
    {
      key: 'url',
      label: t('business.urlImport.chooser.fromUrl', 'Import from URL'),
      path: `/business/items/add-from-url${locationQuery}`,
      icon: <LinkIcon fontSize="small" />,
      testId: 'add-item-method-url',
    },
  ];

  return (
    <Box
      role="tablist"
      aria-label={t(
        'business.urlImport.chooser.ariaLabel',
        'Choose how to add an item'
      )}
      sx={{
        display: 'grid',
        gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
        gap: 1.5,
        mb: 3,
      }}
    >
      {options.map((opt) => {
        const isSelected = active === opt.key;
        return (
          <Paper
            key={opt.key}
            component="button"
            type="button"
            role="tab"
            aria-selected={isSelected}
            data-testid={opt.testId}
            variant="outlined"
            onClick={() => {
              if (!isSelected) navigate(opt.path);
            }}
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1.5,
              px: 2,
              py: 1.75,
              borderRadius: 2.5,
              textAlign: 'left',
              cursor: isSelected ? 'default' : 'pointer',
              borderWidth: isSelected ? 2 : 1,
              borderColor: isSelected ? 'primary.main' : 'divider',
              bgcolor: isSelected
                ? 'rgba(10, 79, 181, 0.04)'
                : 'background.paper',
              transition: 'border-color 0.15s ease, background-color 0.15s ease',
              '&:hover': isSelected
                ? {}
                : {
                    borderColor: 'primary.light',
                    bgcolor: 'action.hover',
                  },
            }}
          >
            <Stack
              alignItems="center"
              justifyContent="center"
              sx={{
                width: 36,
                height: 36,
                borderRadius: 1.5,
                bgcolor: isSelected
                  ? 'rgba(10, 79, 181, 0.1)'
                  : 'action.hover',
                color: isSelected ? 'primary.main' : 'text.secondary',
                flexShrink: 0,
              }}
            >
              {opt.icon}
            </Stack>
            <Typography
              variant="subtitle1"
              sx={{
                fontWeight: 600,
                color: isSelected ? 'text.primary' : 'text.primary',
              }}
            >
              {opt.label}
            </Typography>
          </Paper>
        );
      })}
    </Box>
  );
};

export default AddItemMethodChooser;
