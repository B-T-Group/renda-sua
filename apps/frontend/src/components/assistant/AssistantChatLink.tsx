import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import { Chip, alpha, useTheme } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  getAssistantLinkA11yLabel,
  getAssistantLinkLabel,
  isExternalAssistantUrl,
} from '../../utils/assistantChatLinks';

type Props = {
  url: string;
  /** Markdown link label, or the raw URL for bare links. */
  text: string;
  onClick: (e: React.MouseEvent, url: string) => void;
};

/**
 * Compact clickable chip for URLs inside assistant chat bubbles.
 * Shows a friendly label; full URL stays on title / aria-label.
 */
export function AssistantChatLink({ url, text, onClick }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const translate = (
    key: string,
    fallback: string,
    options?: Record<string, string>
  ) => t(key, { defaultValue: fallback, ...options });
  const label = getAssistantLinkLabel(url, text, translate);
  const a11y = getAssistantLinkA11yLabel(url, label, translate);
  const external = isExternalAssistantUrl(url);

  return (
    <Chip
      component="span"
      clickable
      size="small"
      title={url}
      aria-label={a11y}
      label={label}
      icon={
        external ? (
          <OpenInNewIcon sx={{ fontSize: '14px !important' }} />
        ) : undefined
      }
      onClick={(e) => {
        e.preventDefault();
        onClick(e, url);
      }}
      sx={{
        mx: 0.25,
        my: 0.25,
        verticalAlign: 'middle',
        maxWidth: '100%',
        height: 28,
        fontWeight: 600,
        fontSize: '0.8125rem',
        color: theme.palette.primary.main,
        borderColor: theme.palette.divider,
        backgroundColor: alpha(theme.palette.primary.main, 0.06),
        '& .MuiChip-label': {
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          px: 1,
        },
        '& .MuiChip-icon': {
          color: theme.palette.primary.main,
          ml: 0.75,
        },
        '&:hover': {
          borderColor: theme.palette.primary.main,
          backgroundColor: alpha(theme.palette.primary.main, 0.12),
        },
      }}
      variant="outlined"
    />
  );
}
