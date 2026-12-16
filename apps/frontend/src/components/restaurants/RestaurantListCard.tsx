import RestaurantOutlinedIcon from '@mui/icons-material/RestaurantOutlined';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Chip from '@mui/material/Chip';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink } from 'react-router-dom';
import coverKitchen from '../../assets/restaurants/cover-kitchen.jpg';
import coverTable from '../../assets/restaurants/cover-table.jpg';
import { restaurantPath, type RestaurantDish, type RestaurantRow } from '../../types/restaurants';
import { formatDistanceKm } from '../../utils/formatDistanceKm';
import { hashStoreName } from '../../utils/storeAvatarPalette';
import { formatMoney } from '../../utils/money';
import { restaurantOpenLabel } from '../../utils/restaurantLabels';

const COVERS = [coverTable, coverKitchen];

export function restaurantInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

export function RestaurantLogo({
  name,
  logoUrl,
  size = 56,
}: {
  name: string;
  logoUrl: string | null | undefined;
  size?: number;
}) {
  const [failed, setFailed] = useState(false);
  const showLogo = Boolean(logoUrl) && !failed;
  return (
    <Box
      sx={{
        width: size,
        height: size,
        borderRadius: 2,
        border: '3px solid #fff',
        boxShadow: 2,
        bgcolor: showLogo ? '#fff' : '#B45309',
        color: '#fff',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        flexShrink: 0,
        fontWeight: 800,
        fontSize: size * 0.36,
      }}
    >
      {showLogo ? (
        <Box
          component="img"
          src={logoUrl ?? undefined}
          alt=""
          onError={() => setFailed(true)}
          sx={{ width: '100%', height: '100%', objectFit: 'contain' }}
        />
      ) : (
        restaurantInitials(name)
      )}
    </Box>
  );
}

export function RestaurantOpenBadge({ restaurant }: { restaurant: RestaurantRow }) {
  const { t, i18n } = useTranslation();
  const label = restaurantOpenLabel(restaurant, t, i18n.language);
  if (!label) return null;
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.5,
        px: 1,
        py: 0.25,
        borderRadius: 999,
        bgcolor: 'rgba(255,255,255,0.94)',
        fontSize: '0.78rem',
        fontWeight: 700,
        whiteSpace: 'nowrap',
      }}
    >
      <Box
        component="span"
        sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: label.open ? '#1E9E4A' : '#9CA3AF' }}
      />
      <Box component="span" sx={{ color: label.open ? '#146C34' : '#4B5563' }}>
        {label.text}
      </Box>
      {label.detail ? (
        <Box component="span" sx={{ color: '#4B5563', fontWeight: 500 }}>
          · {label.detail}
        </Box>
      ) : null}
    </Box>
  );
}

export function RestaurantModeChips({ restaurant }: { restaurant: RestaurantRow }) {
  const { t } = useTranslation();
  const modes = restaurant.order_modes ?? { delivery: false, pickup: false, eat_in: false };
  const chips: string[] = [];
  if (modes.delivery) chips.push(t('restaurants.mode.delivery', 'Delivery'));
  if (modes.pickup) chips.push(t('restaurants.mode.pickup', 'Pickup'));
  if (modes.eat_in) chips.push(t('restaurants.mode.eatIn', 'Eat in'));
  if (chips.length === 0) return null;
  return (
    <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap' }}>
      {chips.map((label) => (
        <Chip
          key={label}
          label={label}
          size="small"
          sx={{ bgcolor: '#E8F0FC', color: '#0A4FB5', fontWeight: 700, height: 24 }}
        />
      ))}
    </Box>
  );
}

export function restaurantMetaLine(
  restaurant: RestaurantRow,
  t: (key: string, fallback: string, opts?: Record<string, unknown>) => string
): string {
  const km = formatDistanceKm(restaurant.distance_meters);
  const dishes = t('foods.restaurants.dishCount', '{{count}} dishes', {
    count: restaurant.dish_count,
  });
  return [
    restaurant.cuisine_label?.trim() || null,
    restaurant.city?.trim() || null,
    km ? t('foods.distanceFromYou', '{{km}} km from you', { km }) : null,
    dishes,
  ]
    .filter(Boolean)
    .join(' · ');
}

function PreviewDish({ dish, to }: { dish: RestaurantDish; to: string }) {
  const price = dish.has_active_deal && dish.client_discounted_price != null
    ? dish.client_discounted_price
    : dish.client_price;
  return (
    <Box
      component={RouterLink}
      to={to}
      sx={{ textDecoration: 'none', color: 'inherit', minWidth: 0, display: 'block' }}
    >
      <Box
        sx={{
          aspectRatio: '1 / 1',
          borderRadius: 2,
          overflow: 'hidden',
          bgcolor: '#FFF4D6',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {dish.image_url ? (
          <Box
            component="img"
            src={dish.image_url}
            alt=""
            loading="lazy"
            sx={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        ) : (
          <RestaurantOutlinedIcon aria-hidden sx={{ fontSize: 30, color: '#B45309', opacity: 0.55 }} />
        )}
      </Box>
      <Typography
        variant="body2"
        fontWeight={700}
        sx={{
          mt: 0.5,
          display: '-webkit-box',
          WebkitLineClamp: 2,
          WebkitBoxOrient: 'vertical',
          overflow: 'hidden',
          overflowWrap: 'anywhere',
          // Keep prices on one line across the row when names wrap on phones.
          minHeight: { xs: '2.86em', sm: 0 },
        }}
      >
        {dish.name}
      </Typography>
      {price != null ? (
        <Typography
          variant="body2"
          fontWeight={800}
          sx={{ color: '#0A4FB5', whiteSpace: 'nowrap', fontSize: { xs: '0.8rem', sm: '0.875rem' } }}
        >
          {formatMoney(price, dish.currency || 'XAF')}
        </Typography>
      ) : null}
    </Box>
  );
}

/** Food page restaurant card: cover, logo, facts, modes, up to 4 preview dishes, full-menu button. */
export default function RestaurantListCard({ restaurant }: { restaurant: RestaurantRow }) {
  const { t } = useTranslation();
  const name = restaurant.name?.trim() || restaurant.business_name?.trim() || t('stores.unnamed', 'Store');
  const to = restaurantPath(restaurant.business_location_id);
  const cover = restaurant.preview_dishes.find((d) => d.image_url)?.image_url
    ?? COVERS[hashStoreName(name) % COVERS.length];
  const closed = restaurant.is_open_now === false;
  const cta = closed && restaurant.next_change?.local_time && restaurant.next_change.type === 'opens'
    ? t('restaurants.seeFullMenuOrderFor', 'See full menu · Order for {{time}}', {
        time: restaurant.next_change.local_time,
      })
    : t('restaurants.seeFullMenuCount', 'See full menu · {{count}} dishes', {
        count: restaurant.dish_count,
      });

  return (
    <Paper
      elevation={0}
      component="article"
      aria-label={name}
      sx={{ border: 1, borderColor: 'divider', borderRadius: 3, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}
    >
      <Box component={RouterLink} to={to} sx={{ display: 'block', position: 'relative', textDecoration: 'none' }} aria-label={t('foods.restaurants.openMenu', 'Open {{name}} menu', { name })}>
        <Box sx={{ position: 'relative', aspectRatio: '3 / 1', bgcolor: '#1c1410', overflow: 'hidden' }}>
          <Box component="img" src={cover} alt="" loading="lazy" sx={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          <Box sx={{ position: 'absolute', top: 10, right: 10 }}>
            <RestaurantOpenBadge restaurant={restaurant} />
          </Box>
        </Box>
        <Box sx={{ position: 'absolute', left: 16, bottom: -24 }}>
          <RestaurantLogo name={name} logoUrl={restaurant.logo_url} />
        </Box>
      </Box>
      <Box sx={{ px: 2, pt: 3.5, pb: 2, display: 'flex', flexDirection: 'column', gap: 1, flex: 1 }}>
        <Box component={RouterLink} to={to} sx={{ textDecoration: 'none', color: 'inherit' }}>
          <Typography variant="h6" component="h2" fontWeight={800} sx={{ lineHeight: 1.2 }}>
            {name}
          </Typography>
        </Box>
        <Typography variant="body2" color="text.secondary">
          {restaurantMetaLine(restaurant, t as never)}
        </Typography>
        <RestaurantModeChips restaurant={restaurant} />
        {restaurant.preview_dishes.length > 0 ? (
          <Box
            sx={{
              display: 'grid',
              gap: 1.25,
              gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
              mt: 0.5,
            }}
          >
            {restaurant.preview_dishes.slice(0, 4).map((dish) => (
              <PreviewDish key={dish.inventory_item_id} dish={dish} to={to} />
            ))}
          </Box>
        ) : null}
        <ButtonBase
          component={RouterLink}
          to={to}
          sx={{
            mt: 'auto',
            width: '100%',
            justifyContent: 'space-between',
            px: 2,
            py: 1.25,
            borderRadius: 2,
            bgcolor: closed ? '#E8F0FC' : '#0A4FB5',
            color: closed ? '#0A4FB5' : '#fff',
            fontWeight: 800,
          }}
        >
          <span>{cta}</span>
          <ChevronRightIcon fontSize="small" />
        </ButtonBase>
      </Box>
    </Paper>
  );
}

