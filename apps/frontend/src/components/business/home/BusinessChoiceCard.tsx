import {
  CheckBox,
  CheckBoxOutlineBlank,
  CheckCircle,
} from '@mui/icons-material';
import { Box, Card, CardActionArea, Typography } from '@mui/material';
import React from 'react';
import { swiftRadius } from '../../../theme/themeUtils';

export const BusinessChoiceCard: React.FC<{
  icon: React.ReactNode;
  title: React.ReactNode;
  description: React.ReactNode;
  selected: boolean;
  disabled?: boolean;
  onClick: () => void;
  testId: string;
  multiple?: boolean;
}> = ({
  icon,
  title,
  description,
  selected,
  disabled,
  onClick,
  testId,
  multiple = false,
}) => {
  const indicator = multiple ? (
    selected ? (
      <CheckBox color="primary" />
    ) : (
      <CheckBoxOutlineBlank color="disabled" />
    )
  ) : selected ? (
    <CheckCircle color="primary" />
  ) : null;

  return (
    <Card
      variant="outlined"
      data-testid={multiple ? undefined : testId}
      sx={{
        borderWidth: 2,
        borderColor: selected ? 'primary.main' : 'divider',
        bgcolor: selected ? 'rgba(10,79,181,0.06)' : 'background.paper',
        borderRadius: swiftRadius.card,
      }}
    >
      <CardActionArea
        data-testid={multiple ? testId : undefined}
        role={multiple ? 'checkbox' : 'radio'}
        aria-checked={selected}
        disabled={disabled}
        onClick={onClick}
        sx={
          multiple
            ? {
                px: { xs: 2, sm: 2.5 },
                py: 2,
                minHeight: 112,
                display: 'grid',
                gridTemplateColumns: '44px minmax(0, 1fr) 24px',
                alignItems: 'center',
                columnGap: 1.5,
                rowGap: 1,
                textAlign: 'left',
              }
            : { p: 2, display: 'flex', alignItems: 'flex-start', gap: 1.5 }
        }
      >
        <Box
          sx={{
            width: 44,
            height: 44,
            borderRadius: multiple ? '12px' : 2,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            bgcolor:
              multiple && selected
                ? 'rgba(10,79,181,0.16)'
                : 'rgba(10,79,181,0.1)',
            color: 'primary.main',
            flexShrink: 0,
          }}
        >
          {icon}
        </Box>
        {multiple ? (
          <>
            <Typography variant="subtitle1" fontWeight={700}>
              {title}
            </Typography>
            {indicator}
            <Typography
              variant="body2"
              color="text.secondary"
              sx={{ gridColumn: '1 / -1' }}
            >
              {description}
            </Typography>
          </>
        ) : (
          <>
            <Box sx={{ flex: 1 }}>
              <Typography variant="subtitle1" fontWeight={700}>
                {title}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {description}
              </Typography>
            </Box>
            {indicator}
          </>
        )}
      </CardActionArea>
    </Card>
  );
};
