import { AutoAwesome as AutoAwesomeIcon, CheckCircle as CheckCircleIcon } from '@mui/icons-material';
import {
  Box,
  Button,
  Card,
  CardActionArea,
  Chip,
  Stack,
  Typography,
} from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import type { AiReadyOutcome } from '../../hooks/useAiReadyCleanupCards';
import type { AiReadyCleanupCard } from '../../utils/aiReadyCleanup';
import { AI_READY_PHOTO_ASPECT, aiReadyBeforeInsetSize, containedImageRect } from '../../utils/aiReadyImageLayout';

export interface AiReadyCleanupCardsProps {
  cards: AiReadyCleanupCard[];
  busyId: string | null;
  failedId: string | null;
  done: Record<string, AiReadyOutcome>;
  onOpen: (card: AiReadyCleanupCard) => void;
  onAccept: (card: AiReadyCleanupCard) => void;
  onReject: (card: AiReadyCleanupCard) => void;
}


const ReadyCleanupPhoto: React.FC<{
  card: AiReadyCleanupCard;
  chipLabel: string;
  beforeLabel: string;
}> = ({ card, chipLabel, beforeLabel }) => {
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const [aspect, setAspect] = React.useState<number | null>(null);
  const [areaHeight, setAreaHeight] = React.useState(200);
  const ratio = aspect ?? AI_READY_PHOTO_ASPECT;
  const beforeSize = aiReadyBeforeInsetSize(areaHeight);
  const photoRect = containedImageRect({
    wrapWidth: wrapRef.current?.clientWidth || 0,
    wrapHeight: areaHeight,
    aspect: ratio,
  });

  React.useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') {
      if (el) setAreaHeight(el.clientHeight || 200);
      return undefined;
    }
    const update = () => setAreaHeight(el.clientHeight || 200);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ratio]);

  return (
    <Box
      ref={wrapRef}
      data-testid={`ai-ready-photo-${card.id}`} data-aspect={String(ratio)}
      sx={{
        position: 'relative',
        width: '100%',
        aspectRatio: `${ratio}`,
        maxHeight: '70vh',
        bgcolor: 'action.hover',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      <Box
        component="img"
        src={card.cleanedUrl}
        alt=""
        onLoad={(event: React.SyntheticEvent<HTMLImageElement>) => {
          const image = event.currentTarget;
          if (image.naturalWidth > 0 && image.naturalHeight > 0) {
            setAspect(image.naturalWidth / image.naturalHeight);
          }
        }}
        sx={{
          width: '100%',
          height: '100%',
          objectFit: 'contain',
          objectPosition: 'center',
          display: 'block',
        }}
      />
      <Chip
        size="small"
        color="primary"
        icon={<AutoAwesomeIcon />}
        label={chipLabel}
        sx={{ position: 'absolute', top: photoRect.y + 10, left: photoRect.x + 10, fontWeight: 700 }}
      />
      {card.originalUrl ? (
        <Box
          sx={{
            position: 'absolute',
            left: photoRect.x + 10,
            bottom: Math.max(10, areaHeight - (photoRect.y + photoRect.height) + 10),
            width: beforeSize,
            height: beforeSize,
            borderRadius: 1.5,
            border: '2px solid #fff',
            overflow: 'hidden',
          }}
        >
          <Box
            component="img"
            src={card.originalUrl}
            alt=""
            sx={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
          />
          <Typography
            component="span"
            sx={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              textAlign: 'center',
              fontSize: 10,
              fontWeight: 700,
              color: '#fff',
              bgcolor: 'rgba(0,0,0,0.55)',
            }}
          >
            {beforeLabel}
          </Typography>
        </Box>
      ) : null}
    </Box>
  );
};

/**
 * Finished AI photo cleanups, shown at the top of the dashboard so the seller
 * sees the new photo and can Accept or Keep original without opening a menu.
 */
const AiReadyCleanupCards: React.FC<AiReadyCleanupCardsProps> = ({
  cards,
  busyId,
  failedId,
  done,
  onOpen,
  onAccept,
  onReject,
}) => {
  const { t } = useTranslation();
  if (cards.length === 0) return null;

  return (
    <Box
      component="section"
      data-testid="ai-ready-section"
      aria-label={t('business.dashboard.aiReady.sectionA11y', 'Ready for you, {{count}}', {
        count: cards.length,
      })}
      sx={{ mb: 3 }}
    >
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
        <Typography
          variant="overline"
          color="text.secondary"
          sx={{ letterSpacing: 0.8, fontWeight: 600 }}
        >
          {t('business.dashboard.aiReady.sectionTitle', 'Ready for you')}
        </Typography>
        <Typography variant="subtitle2" color="primary">
          {cards.length}
        </Typography>
      </Stack>
      <Box
        sx={{
          display: 'grid',
          gap: 2,
          alignItems: 'start',
          gridTemplateColumns: { xs: '1fr', md: 'repeat(2, 1fr)', lg: 'repeat(3, 1fr)' },
        }}
      >
        {cards.map((card) => {
          const outcome = done[card.id];
          const busy = busyId === card.id;
          const title = t('business.dashboard.aiReady.cleanup.title', 'Your photo just got a glow-up');
          const subtitle = card.itemName
            ? t(
                'business.dashboard.aiReady.cleanup.subtitleNamed',
                'Click to compare “{{name}}” before and after.',
                { name: card.itemName }
              )
            : t(
                'business.dashboard.aiReady.cleanup.subtitle',
                'Click to compare before and after.'
              );
          return (
            <Card
              key={card.id}
              data-testid={`ai-ready-card-${card.id}`}
              variant="outlined"
              sx={{ borderColor: 'primary.main', borderWidth: 1.5, overflow: 'hidden' }}
            >
              <CardActionArea
                onClick={() => onOpen(card)}
                aria-label={`${title}. ${subtitle}`}
              >
                <ReadyCleanupPhoto
                  card={card}
                  chipLabel={t('business.dashboard.aiReady.cleanup.chip', 'AI photo')}
                  beforeLabel={t('business.dashboard.aiReady.cleanup.before', 'Before')}
                />
                <Box sx={{ px: 2, pt: 1.5 }}>
                  <Typography variant="subtitle1" fontWeight={700} noWrap>
                    {title}
                  </Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ minHeight: 40 }}>
                    {subtitle}
                  </Typography>
                </Box>
              </CardActionArea>
              <Box sx={{ px: 2, pb: 2, pt: 1 }}>
                {outcome ? (
                  <Stack
                    direction="row"
                    spacing={1}
                    alignItems="center"
                    role="status"
                    sx={{ minHeight: 40, px: 1.5, borderRadius: 1.5, bgcolor: 'success.light' }}
                  >
                    <CheckCircleIcon fontSize="small" color="success" />
                    <Typography variant="subtitle2" fontWeight={700}>
                      {outcome === 'accepted'
                        ? t('business.dashboard.aiReady.cleanup.accepted', 'Photo updated')
                        : t(
                            'business.dashboard.aiReady.cleanup.rejected',
                            'Kept your original photo'
                          )}
                    </Typography>
                  </Stack>
                ) : (
                  <>
                    {failedId === card.id ? (
                      <Typography variant="caption" color="error" role="alert" sx={{ display: 'block', mb: 1 }}>
                        {t('business.dashboard.aiReady.error', 'Something went wrong. Try again.')}
                      </Typography>
                    ) : null}
                    <Stack direction="row" spacing={1.5}>
                      <Button
                        fullWidth
                        variant="outlined"
                        disabled={busy}
                        onClick={() => onReject(card)}
                        data-testid={`ai-ready-reject-${card.id}`}
                      >
                        {t('business.dashboard.aiReady.cleanup.reject', 'Keep original')}
                      </Button>
                      <Button
                        fullWidth
                        variant="contained"
                        disabled={busy}
                        onClick={() => onAccept(card)}
                        data-testid={`ai-ready-accept-${card.id}`}
                      >
                        {t('business.dashboard.aiReady.cleanup.accept', 'Accept')}
                      </Button>
                    </Stack>
                  </>
                )}
              </Box>
            </Card>
          );
        })}
      </Box>
    </Box>
  );
};

export default AiReadyCleanupCards;
