import {
  Call as CallIcon,
  Message as MessageIcon,
  Person as PersonIcon,
  Star as StarIcon,
  Verified as VerifiedIcon,
} from '@mui/icons-material';
import { Avatar, Box, Button, Stack, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  agentCallUrl,
  agentCardStatus,
  formatAgentRating,
  visibleAgentCard,
  type AgentCardOrder,
} from '../../utils/assignedAgentCard';

export interface AssignedAgentCardProps {
  order: AgentCardOrder;
  viewer: 'client' | 'business';
  onMessage?: () => void;
  children?: ReactNode;
}

/** Shared by the client and business order details. */
export function AssignedAgentCard({
  order,
  viewer,
  onMessage,
  children,
}: AssignedAgentCardProps) {
  const { t, i18n } = useTranslation();
  const agent = visibleAgentCard(order);
  if (!agent) return null;

  const name =
    agent.display_name?.trim() ||
    t('assignedAgentCard.fallbackName', 'Your delivery agent');
  const callUrl = agentCallUrl(agent.phone_number);
  const status = agentCardStatus(order, viewer);
  const rating = agent.rating
    ? formatAgentRating(agent.rating.average, i18n.language)
    : '';

  return (
    <Box
      component="section"
      data-testid="assigned-agent-card"
      aria-label={t('assignedAgentCard.label', 'Delivery agent')}
      sx={{
        mb: 2,
        p: 2,
        bgcolor: 'background.paper',
        border: 1,
        borderColor: 'divider',
        borderLeft: 4,
        borderLeftColor: 'success.main',
        borderRadius: 2,
      }}
    >
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={2}
        alignItems={{ xs: 'stretch', sm: 'center' }}
        justifyContent="space-between"
      >
        <Stack
          direction="row"
          spacing={2}
          alignItems="center"
          sx={{ minWidth: 0 }}
        >
          <Avatar
            key={agent.agent_id}
            src={agent.profile_picture_url || undefined}
            alt={name}
            sx={{ width: 60, height: 60, flexShrink: 0 }}
          >
            <PersonIcon
              data-testid="assigned-agent-default-avatar"
              sx={{ fontSize: 36 }}
            />
          </Avatar>
          <Box sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
            <Typography
              variant="caption"
              color="text.secondary"
              display="block"
            >
              {t('assignedAgentCard.label', 'Delivery agent')}
            </Typography>
            <Typography
              variant="h6"
              component="h2"
              fontWeight={700}
              lineHeight={1.3}
            >
              {name}
            </Typography>
            {agent.is_verified || agent.rating ? (
              <Stack
                direction="row"
                spacing={1.5}
                alignItems="center"
                flexWrap="wrap"
                useFlexGap
              >
                {agent.is_verified ? (
                  <Stack direction="row" spacing={0.5} alignItems="center">
                    <VerifiedIcon sx={{ fontSize: 16 }} color="success" />
                    <Typography variant="body2" color="success.main">
                      {t('assignedAgentCard.verified', 'Verified')}
                    </Typography>
                  </Stack>
                ) : null}
                {agent.rating ? (
                  <Stack
                    direction="row"
                    spacing={0.5}
                    alignItems="center"
                    aria-label={t('assignedAgentCard.ratingA11y', {
                      defaultValue:
                        'Rating {{rating}} out of 5, {{count}} ratings',
                      rating,
                      count: agent.rating.count,
                    })}
                  >
                    <StarIcon sx={{ fontSize: 16 }} color="warning" />
                    <Typography variant="body2" color="text.secondary">
                      {rating} ({agent.rating.count})
                    </Typography>
                  </Stack>
                ) : null}
              </Stack>
            ) : null}
            <Typography variant="body2" sx={{ mt: 0.5 }}>
              {t(status.key, status.fallback)}
            </Typography>
          </Box>
        </Stack>
        <Stack direction="row" spacing={1} sx={{ flexShrink: 0 }}>
          {callUrl ? (
            <Button
              component="a"
              href={callUrl}
              variant="outlined"
              startIcon={<CallIcon />}
              aria-label={t('assignedAgentCard.callA11y', {
                defaultValue: 'Call {{name}}',
                name,
              })}
              sx={{ flex: { xs: 1, sm: 'none' }, minHeight: 44 }}
            >
              {t('assignedAgentCard.call', 'Call')}
            </Button>
          ) : null}
          {onMessage ? (
            <Button
              variant="contained"
              startIcon={<MessageIcon />}
              onClick={onMessage}
              aria-label={t(
                'assignedAgentCard.messageA11y',
                'Send a message about this order'
              )}
              sx={{ flex: { xs: 1, sm: 'none' }, minHeight: 44 }}
            >
              {t('assignedAgentCard.message', 'Message')}
            </Button>
          ) : null}
        </Stack>
      </Stack>
      {children ? (
        <Stack spacing={1.5} sx={{ mt: 2 }}>
          {children}
        </Stack>
      ) : null}
    </Box>
  );
}

export default AssignedAgentCard;
