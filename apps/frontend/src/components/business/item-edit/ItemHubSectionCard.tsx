import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import { Box, Button, Card, Chip, Stack, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import React from 'react';
import { useTranslation } from 'react-i18next';

type Props = {
  icon: React.ReactNode;
  title: string;
  summary: string;
  badge?: { label: string; tone: 'error' | 'warning' } | null;
  /** Draft items: the step is not finished yet. */
  todo?: boolean;
  onEdit: () => void;
  children?: React.ReactNode;
  testId: string;
};

/** One section of the item page: what it holds today and an Edit button. */
export function ItemHubSectionCard({ icon, title, summary, badge, todo = false, onEdit, children, testId }: Props) {
  const { t } = useTranslation();
  return (
    <Card
      variant="outlined"
      data-testid={testId}
      sx={(theme) => ({
        p: 2,
        borderRadius: 2,
        cursor: 'pointer',
        bgcolor: todo ? alpha(theme.palette.warning.main, 0.08) : 'background.paper',
        borderColor: todo ? alpha(theme.palette.warning.main, 0.4) : 'divider',
        '&:hover': { borderColor: 'primary.main' },
      })}
      onClick={onEdit}
    >
      <Stack direction="row" spacing={2} alignItems="center">
        <Box
          sx={(theme) => ({
            width: 40,
            height: 40,
            borderRadius: 1.5,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            alignSelf: 'flex-start',
            color: 'primary.main',
            bgcolor: alpha(theme.palette.primary.main, 0.1),
          })}
        >
          {icon}
        </Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
              {title}
            </Typography>
            {badge ? (
              <Chip size="small" color={badge.tone} variant="outlined" label={badge.label} sx={{ height: 20, fontWeight: 700 }} />
            ) : null}
            {todo ? (
              <Chip size="small" color="warning" label={t('business.itemEdit.todo', 'To do')} sx={{ height: 20, fontWeight: 700 }} />
            ) : null}
          </Stack>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
            {summary}
          </Typography>
          {children ? <Box sx={{ mt: 1 }}>{children}</Box> : null}
        </Box>
        <Button
          variant="outlined"
          size="small"
          onClick={(e) => {
            e.stopPropagation();
            onEdit();
          }}
          data-testid={`${testId}-edit`}
          sx={{ flexShrink: 0, display: { xs: 'none', sm: 'inline-flex' } }}
        >
          {t('business.itemEdit.edit', 'Edit')}
        </Button>
        <ChevronRightIcon color="action" sx={{ display: { xs: 'block', sm: 'none' } }} />
      </Stack>
    </Card>
  );
}
