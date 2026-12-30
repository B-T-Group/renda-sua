import CheckOutlined from '@mui/icons-material/CheckOutlined';
import ArrowForwardOutlined from '@mui/icons-material/ArrowForwardOutlined';
import BoltOutlined from '@mui/icons-material/BoltOutlined';
import ChevronLeftOutlined from '@mui/icons-material/ChevronLeftOutlined';
import ChevronRightOutlined from '@mui/icons-material/ChevronRightOutlined';
import ImageOutlined from '@mui/icons-material/ImageOutlined';
import LanguageOutlined from '@mui/icons-material/LanguageOutlined';
import LightbulbOutlined from '@mui/icons-material/LightbulbOutlined';
import LibraryAddOutlined from '@mui/icons-material/LibraryAddOutlined';
import QrCode2Outlined from '@mui/icons-material/QrCode2Outlined';
import StorefrontOutlined from '@mui/icons-material/StorefrontOutlined';
import WhatsApp from '@mui/icons-material/WhatsApp';
import { Box, Button, ButtonBase, IconButton, Paper, Stack, Typography } from '@mui/material';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import type { DashboardAggregates } from '../../../hooks/useDashboardAggregates';
import { capturePostHogEvent } from '../../../utils/posthog';
import { storePosterPath, whatsappShareUrl } from '../../../utils/storeQr';
import {
  parseDismissedTips,
  selectSellingTips,
  sellingTipsStorageKey,
  type SellingTipId,
} from '../../../utils/businessSellingTips';

type Copy = { title: [string, string]; body: [string, string]; cta: [string, string] };

const TIP_COPY: Record<SellingTipId, Copy> = {
  whatsapp: {
    title: ['business.sellingTips.whatsapp.title', 'Share your store on WhatsApp'],
    body: ['business.sellingTips.whatsapp.body', 'Send your store link to contacts, groups and your Status so more people can find you.'],
    cta: ['business.sellingTips.whatsapp.cta', 'Share on WhatsApp'],
  },
  qr_poster: {
    title: ['business.sellingTips.qr.title', 'Show your store QR code'],
    body: ['business.sellingTips.qr.body', 'Print it and paste it at your shop entrance so passers-by can open your store.'],
    cta: ['business.sellingTips.qr.cta', 'Print poster'],
  },
  variety: {
    title: ['business.sellingTips.variety.title', 'Add a variety of listings'],
    body: ['business.sellingTips.variety.body', 'More choice gives shoppers more reasons to visit your store and come back.'],
    cta: ['business.sellingTips.variety.cta', 'Add an item'],
  },
  clear_photos: {
    title: ['business.sellingTips.photos.title', 'Upload clear photos'],
    body: ['business.sellingTips.photos.body', 'Bright, sharp photos on a plain background help shoppers see what you sell.'],
    cta: ['business.sellingTips.photos.cta', 'Review my items'],
  },
  reel: {
    title: ['business.sellingTips.reel.title', 'Create video reels'],
    body: ['business.sellingTips.reel.body', 'Short videos of your products help shoppers discover them in the reels feed.'],
    cta: ['business.sellingTips.reel.cta', 'Create a reel'],
  },
  profile: {
    title: ['business.sellingTips.profile.title', 'Complete your store profile'],
    body: ['business.sellingTips.profile.body', 'Add your logo and opening hours so shoppers recognize your store and know when to visit.'],
    cta: ['business.sellingTips.profile.cta', 'Edit store profile'],
  },
  respond_orders: {
    title: ['business.sellingTips.orders.title', 'Respond to orders quickly'],
    body: ['business.sellingTips.orders.body', 'Confirm new orders soon so customers get a smooth experience and come back.'],
    cta: ['business.sellingTips.orders.cta', 'See orders'],
  },
  website: {
    title: ['business.sellingTips.website.title', 'Add your website link'],
    body: ['business.sellingTips.website.body', 'If you have a website, add it so shoppers can learn more about your business.'],
    cta: ['business.sellingTips.website.cta', 'Add website'],
  },
};

const TIP_ICONS: Record<SellingTipId, React.ReactElement> = {
  whatsapp: <WhatsApp />,
  qr_poster: <QrCode2Outlined />,
  variety: <LibraryAddOutlined />,
  clear_photos: <ImageOutlined />,
  reel: <ImageOutlined />,
  profile: <StorefrontOutlined />,
  respond_orders: <BoltOutlined />,
  website: <LanguageOutlined />,
};

function readDismissed(businessId: string): string[] {
  try {
    return parseDismissedTips(window.localStorage.getItem(sellingTipsStorageKey(businessId)));
  } catch {
    return [];
  }
}

interface Props {
  businessId: string;
  businessName?: string | null;
  aggregates: DashboardAggregates | null | undefined;
  mainInterest?: string | null;
  websiteUrl?: string | null;
}

/**
 * "Selling tips" on the web business Home: one compact card that pages through
 * tips with arrows. Each tip opens the real feature in one tap and can be
 * dismissed ("Got it"), remembered in this browser per business. Uses only data
 * Home already loads; no extra request. Reels are created in the mobile app
 * only, so the reel tip is not offered on web.
 */
export const BusinessSellingTipsCard: React.FC<Props> = ({
  businessId,
  businessName,
  aggregates,
  mainInterest,
  websiteUrl,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [dismissed, setDismissed] = useState<string[]>(() => readDismissed(businessId));
  const [index, setIndex] = useState(0);
  const viewed = useRef<Set<string>>(new Set());

  useEffect(() => {
    setDismissed(readDismissed(businessId));
  }, [businessId]);

  const tips = useMemo(
    () =>
      selectSellingTips({
        aggregates,
        mainInterest,
        websiteUrl,
        reelsAvailable: false,
        dismissed,
      }),
    [aggregates, dismissed, mainInterest, websiteUrl]
  );

  const safeIndex = tips.length === 0 ? 0 : Math.min(index, tips.length - 1);
  const current = tips[safeIndex];

  useEffect(() => {
    if (!current || viewed.current.has(current)) return;
    viewed.current.add(current);
    capturePostHogEvent('selling_tip_viewed', { tip_id: current, platform: 'web' });
  }, [current]);

  const runAction = useCallback(
    (id: SellingTipId) => {
      capturePostHogEvent('selling_tip_action', { tip_id: id, platform: 'web' });
      const rentOnly = mainInterest === 'rent_items';
      switch (id) {
        case 'whatsapp': {
          const url = `${window.location.origin}/store/${businessId}`;
          const text = t('stores.shareMessage', 'Check out {{name}} on Rendasua: {{url}}', {
            name: businessName ?? '',
            url,
          });
          window.open(whatsappShareUrl(text), '_blank', 'noopener,noreferrer');
          return;
        }
        case 'qr_poster':
          // The poster page resolves a business id to its primary location.
          window.open(storePosterPath(businessId), '_blank', 'noopener,noreferrer');
          return;
        case 'variety':
          navigate(rentOnly ? '/business/onboarding/add-rental-item' : '/business/items/add-from-image');
          return;
        case 'clear_photos':
          navigate(rentOnly ? '/business/rentals/catalog' : '/business/items');
          return;
        case 'reel':
          return;
        case 'profile':
          navigate('/business/locations');
          return;
        case 'respond_orders':
          navigate('/orders');
          return;
        case 'website':
          navigate('/profile?editWebsite=1');
          return;
      }
    },
    [businessId, businessName, mainInterest, navigate, t]
  );

  const dismiss = useCallback(
    (id: SellingTipId) => {
      capturePostHogEvent('selling_tip_dismissed', { tip_id: id, platform: 'web' });
      setDismissed((prev) => {
        const next = Array.from(new Set([...prev, id]));
        try {
          window.localStorage.setItem(sellingTipsStorageKey(businessId), JSON.stringify(next));
        } catch {
          // Storage blocked: the tip stays hidden for this visit only.
        }
        return next;
      });
    },
    [businessId]
  );

  if (!current) return null;
  const copy = TIP_COPY[current];

  return (
    <Paper variant="outlined" data-testid="home-selling-tips" sx={{ p: 2, mb: 2, borderRadius: 2 }}>
      <Stack direction="row" spacing={1} alignItems="center">
        <LightbulbOutlined sx={{ color: 'warning.main', fontSize: 20 }} />
        <Typography variant="subtitle1" component="h2" fontWeight={700} sx={{ flex: 1 }}>
          {t('business.sellingTips.title', 'Selling tips')}
        </Typography>
        {tips.length > 1 ? (
          <Stack direction="row" alignItems="center">
            <IconButton
              size="small"
              data-testid="selling-tips-prev"
              aria-label={t('business.sellingTips.previous', 'Previous tip')}
              onClick={() => setIndex((safeIndex - 1 + tips.length) % tips.length)}
            >
              <ChevronLeftOutlined />
            </IconButton>
            <Typography variant="caption" color="text.secondary" data-testid="selling-tips-position">
              {t('business.sellingTips.position', '{{current}} of {{total}}', {
                current: safeIndex + 1,
                total: tips.length,
              })}
            </Typography>
            <IconButton
              size="small"
              data-testid="selling-tips-next"
              aria-label={t('business.sellingTips.next', 'Next tip')}
              onClick={() => setIndex((safeIndex + 1) % tips.length)}
            >
              <ChevronRightOutlined />
            </IconButton>
          </Stack>
        ) : null}
      </Stack>

      <ButtonBase
        data-testid={`selling-tip-${current}`}
        onClick={() => runAction(current)}
        sx={{ display: 'flex', width: '100%', textAlign: 'left', gap: 1.5, mt: 1.25, p: 0.5, borderRadius: 2, justifyContent: 'flex-start', alignItems: 'center', color: 'text.primary' }}
      >
        <Box
          sx={{
            width: 48,
            height: 48,
            flex: 'none',
            borderRadius: 2,
            bgcolor: 'action.hover',
            color: 'primary.main',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {TIP_ICONS[current]}
        </Box>
        <Box sx={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
          <Typography variant="subtitle2" fontWeight={700} color="text.primary" align="left">
            {t(copy.title[0], copy.title[1])}
          </Typography>
          <Typography variant="body2" color="text.secondary" align="left">
            {t(copy.body[0], copy.body[1])}
          </Typography>
        </Box>
      </ButtonBase>

      <Stack direction="row" spacing={1} justifyContent="flex-end" alignItems="center" sx={{ mt: 1.5 }}>
        <Button
          size="small"
          color="inherit"
          startIcon={<CheckOutlined />}
          data-testid={`selling-tip-dismiss-${current}`}
          onClick={() => dismiss(current)}
          sx={{ color: 'text.secondary', whiteSpace: 'nowrap', flex: 'none' }}
        >
          {t('business.sellingTips.gotIt', 'Got it')}
        </Button>
        <Button
          size="small"
          variant="contained"
          endIcon={<ArrowForwardOutlined />}
          data-testid={`selling-tip-action-${current}`}
          onClick={() => runAction(current)}
          sx={{ minWidth: 0, whiteSpace: 'nowrap' }}
        >
          {t(copy.cta[0], copy.cta[1])}
        </Button>
      </Stack>
    </Paper>
  );
};

export default BusinessSellingTipsCard;
