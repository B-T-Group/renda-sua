import { ArrowForward } from '@mui/icons-material';
import { Box, Button, Stack, Typography } from '@mui/material';
import React, { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import PersonaOrderCard from '../../orders/PersonaOrderCard';

export interface AgentActiveOrdersCarouselProps {
  orders: Array<Record<string, unknown> & { id: string }>;
  onSeeAll?: () => void;
  onActionComplete?: () => void;
}

/**
 * Agent Home: in-progress deliveries, always first. One order fills the width;
 * several snap card by card (two per view on desktop) with a page indicator.
 */
export const AgentActiveOrdersCarousel: React.FC<AgentActiveOrdersCarouselProps> = ({
  orders,
  onSeeAll,
  onActionComplete,
}) => {
  const { t } = useTranslation();
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [page, setPage] = useState(0);

  const onScroll = useCallback(() => {
    const el = trackRef.current;
    if (!el || !el.firstElementChild) return;
    const card = el.firstElementChild as HTMLElement;
    const step = card.offsetWidth + 12;
    const next = Math.max(0, Math.min(orders.length - 1, Math.round(el.scrollLeft / step)));
    setPage((prev) => (prev === next ? prev : next));
  }, [orders.length]);

  const goTo = (i: number) => {
    const el = trackRef.current;
    const card = el?.children[i] as HTMLElement | undefined;
    if (el && card) el.scrollTo({ left: card.offsetLeft - el.offsetLeft, behavior: 'smooth' });
  };

  if (orders.length === 0) return null;
  const several = orders.length > 1;

  return (
    <Box data-testid="home-active-carousel" sx={{ mb: 2 }}>
      <Stack direction="row" alignItems="center" spacing={0.75} sx={{ mb: 1 }}>
        <Typography variant="h6" component="h2" fontWeight={700} sx={{ fontSize: { xs: '0.95rem', sm: '1.25rem' }, lineHeight: 1.25, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {t('agent.earnHome.home.activeOrders', 'Your active deliveries')}
        </Typography>
        <Box
          data-testid="home-active-count"
          sx={{ flexShrink: 0, px: 1, py: 0.25, minWidth: 24, textAlign: 'center', borderRadius: 999, color: 'primary.main', fontWeight: 700, fontSize: '0.75rem', backgroundColor: 'rgba(10,79,181,0.12)' }}
        >
          {orders.length}
        </Box>
        <Box sx={{ flex: 1 }} />
        {onSeeAll && several ? (
          <Button size="small" endIcon={<ArrowForward fontSize="small" />} onClick={onSeeAll} sx={{ fontWeight: 700, flexShrink: 0, whiteSpace: 'nowrap', px: { xs: 0.5, sm: 1 }, minWidth: 0 }} data-testid="home-active-see-all">
            {t('agent.ordersHub.seeAll', 'See all')}
          </Button>
        ) : null}
      </Stack>
      <Box
        ref={trackRef}
        onScroll={onScroll}
        role="region"
        aria-label={t('agent.ordersHub.carouselLabel', 'Active deliveries, swipe to see the next one')}
        sx={{
          display: 'flex',
          gap: '12px',
          overflowX: several ? 'auto' : 'visible',
          scrollSnapType: 'x mandatory',
          scrollbarWidth: 'none',
          '&::-webkit-scrollbar': { display: 'none' },
          pb: 0.5,
        }}
      >
        {orders.map((order) => (
          <Box
            key={order.id}
            data-testid={`home-active-card-${order.id}`}
            sx={{
              flex: '0 0 auto',
              scrollSnapAlign: 'start',
              width: several ? { xs: 'calc(100% - 28px)', md: 'calc(50% - 6px)' } : '100%',
            }}
          >
            <PersonaOrderCard order={order} forcePersona="agent" prominent onActionComplete={onActionComplete} />
          </Box>
        ))}
      </Box>
      {several ? (
        <Stack direction="row" alignItems="center" justifyContent="center" spacing={0.75} sx={{ mt: 1 }} data-testid="home-active-pager">
          {orders.map((order, i) => (
            <Box
              key={order.id}
              component="button"
              type="button"
              aria-label={t('agent.ordersHub.pageOf', '{{current}} of {{total}}', { current: i + 1, total: orders.length })}
              onClick={() => goTo(i)}
              sx={{
                p: 0,
                border: 0,
                cursor: 'pointer',
                height: 6,
                width: i === page ? 18 : 6,
                borderRadius: 3,
                bgcolor: i === page ? 'primary.main' : 'divider',
                transition: 'width 0.2s',
              }}
            />
          ))}
          <Typography variant="caption" color="text.secondary" fontWeight={600} sx={{ ml: 0.75 }}>
            {t('agent.ordersHub.pageOf', '{{current}} of {{total}}', { current: page + 1, total: orders.length })}
          </Typography>
        </Stack>
      ) : null}
    </Box>
  );
};

export default AgentActiveOrdersCarousel;
