import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import { Box, ListItemButton, ListItemIcon, ListItemText } from '@mui/material';
import React from 'react';

export default function LocationSettingRow({
  icon,
  title,
  summary,
  warning,
  onClick,
  testId,
}: {
  icon: React.ReactNode;
  title: string;
  summary: string;
  warning?: string;
  onClick: () => void;
  testId?: string;
}) {
  return (
    <ListItemButton data-testid={testId} onClick={onClick} sx={{ py: 1.25, px: 1.5 }}>
      <ListItemIcon sx={{ minWidth: 40 }}>{icon}</ListItemIcon>
      <ListItemText
        primary={title}
        secondary={
          warning ? (
            <Box component="span" sx={{ color: 'warning.dark' }}>
              {warning}
            </Box>
          ) : (
            summary
          )
        }
        primaryTypographyProps={{ fontWeight: 600 }}
      />
      <ChevronRightIcon color="action" />
    </ListItemButton>
  );
}
