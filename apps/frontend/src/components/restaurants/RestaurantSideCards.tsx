import { MerchantPresenceLine, useMerchantPresence } from '../store/MerchantPresenceLine';
import PlaceOutlinedIcon from '@mui/icons-material/PlaceOutlined';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import AddIcon from '@mui/icons-material/Add';
import RemoveIcon from '@mui/icons-material/Remove';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import type { CartItem } from '../../contexts/CartContext';
import { operatingHoursToEditorValue } from '../../utils/operatingHours';
import type { RestaurantOrderMode, RestaurantRow } from '../../types/restaurants';
import { formatMoney } from '../../utils/money';
import { weekdayLong } from '../../utils/restaurantLabels';
import { StoreWebsiteRow } from '../store/StoreWebsiteRow';
import { safeWebsiteHref } from '../../utils/businessWebsite';

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const;

export function RestaurantAboutCard({ restaurant }: { restaurant: RestaurantRow }) {
  const { t, i18n } = useTranslation();
  const hours = restaurant.operating_hours
    ? restaurant.operating_hours ? operatingHoursToEditorValue(restaurant.operating_hours) : null
    : null;
  const rows = hours
    ? DAYS.map((day) => {
        const d = (hours as Record<string, { enabled?: boolean; start?: string; end?: string } | undefined>)[day];
        return { day, value: d };
      })
    : [];
  const hasHours = rows.some((r) => r.value?.enabled);
  const place = [restaurant.city, restaurant.state].filter((v) => v && v.trim()).join(', ');
  const hasWebsite = Boolean(safeWebsiteHref(restaurant.website_url));
  const presence = useMerchantPresence(restaurant.presence);
  if (!hasHours && !place && !presence && !hasWebsite) return null;
  return (
    <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: 'divider', borderRadius: 3 }}>
      {hasHours ? (
        <>
          <Typography variant="h6" component="h2" fontWeight={800} sx={{ mb: 1 }}>
            {t('restaurants.hours', 'Hours')}
          </Typography>
          <Box component="dl" sx={{ m: 0 }}>
            {rows.map(({ day, value }) => (
              <Box key={day} sx={{ display: 'flex', justifyContent: 'space-between', py: 0.5, borderBottom: 1, borderColor: 'divider' }}>
                <Typography component="dt" variant="body2">{weekdayLong(day, i18n.language)}</Typography>
                <Typography component="dd" variant="body2" sx={{ m: 0 }}>
                  {value?.enabled && value.start && value.end
                    ? value.start + ' – ' + value.end
                    : t('restaurants.closed', 'Closed')}
                </Typography>
              </Box>
            ))}
          </Box>
        </>
      ) : null}
      {place ? (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: hasHours ? 1.5 : 0 }}>
          <PlaceOutlinedIcon sx={{ fontSize: 18, color: '#0A4FB5' }} />
          <Typography variant="body2" color="text.secondary">{place}</Typography>
        </Box>
      ) : null}
      <MerchantPresenceLine presence={restaurant.presence} sx={{ mt: hasHours || place ? 1 : 0 }} />
      {hasWebsite ? (
        <Box sx={{ mt: hasHours || place || presence ? 1.5 : 0 }}>
          <StoreWebsiteRow websiteUrl={restaurant.website_url} />
        </Box>
      ) : null}
    </Paper>
  );
}

/** Right column: this restaurant's lines from the shared cart, subtotal and checkout. */
export function RestaurantOrderCard({
  lines,
  mode,
  currency,
  onAdd,
  onRemove,
  onSignIn,
  signedIn,
}: {
  lines: CartItem[];
  mode: RestaurantOrderMode;
  currency: string;
  onAdd: (line: CartItem) => void;
  onRemove: (line: CartItem) => void;
  onSignIn: () => void;
  signedIn: boolean;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const subtotal = lines.reduce((sum, line) => sum + line.itemData.price * line.quantity, 0);
  const modeLabel =
    mode === 'pickup'
      ? t('restaurants.mode.pickup', 'Pickup')
      : mode === 'eat_in'
        ? t('restaurants.mode.eatIn', 'Eat in')
        : t('restaurants.mode.delivery', 'Delivery');
  return (
    <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: 'divider', borderRadius: 3 }} component="section" aria-label={t('restaurants.yourOrder', 'Your order')}>
      <Typography variant="h6" component="h2" fontWeight={800} sx={{ mb: 1.5 }}>
        {t('restaurants.yourOrderMode', 'Your order · {{mode}}', { mode: modeLabel })}
      </Typography>
      {lines.length === 0 ? (
        <Typography variant="body2" color="text.secondary">
          {t('restaurants.orderEmpty', 'Tap + next to a dish to start your order.')}
        </Typography>
      ) : (
        <>
          {lines.map((line) => (
            <Box key={line.inventoryItemId + (line.variantId ?? '')} sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.75 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', border: 1, borderColor: 'divider', borderRadius: 999 }}>
                <IconButton size="small" onClick={() => onRemove(line)} aria-label={t('restaurants.removeOne', 'Remove one {{name}}', { name: line.itemData.name })}>
                  <RemoveIcon sx={{ fontSize: 16 }} />
                </IconButton>
                <Typography variant="body2" fontWeight={700}>{line.quantity}</Typography>
                <IconButton size="small" onClick={() => onAdd(line)} aria-label={t('restaurants.addOne', 'Add one {{name}}', { name: line.itemData.name })}>
                  <AddIcon sx={{ fontSize: 16 }} />
                </IconButton>
              </Box>
              <Typography variant="body2" sx={{ flex: 1, minWidth: 0 }} noWrap>
                {line.itemData.name}
              </Typography>
              <Typography variant="body2" fontWeight={700} sx={{ whiteSpace: 'nowrap' }}>
                {formatMoney(line.itemData.price * line.quantity, line.itemData.currency || currency)}
              </Typography>
            </Box>
          ))}
          <Divider sx={{ my: 1.5 }} />
          <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
            <Typography fontWeight={800}>{t('cart.subtotal', 'Subtotal')}</Typography>
            <Typography fontWeight={800}>{formatMoney(subtotal, currency)}</Typography>
          </Box>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1.5 }}>
            {t('restaurants.feesAtCheckout', 'Service fee, taxes and delivery are shown at checkout.')}
          </Typography>
          <Button
            variant="contained"
            fullWidth
            size="large"
            onClick={() => (signedIn ? navigate('/checkout') : onSignIn())}
            sx={{ bgcolor: '#0A4FB5', fontWeight: 800, borderRadius: 2 }}
          >
            {signedIn
              ? t('restaurants.goToCheckout', 'Go to checkout')
              : t('restaurants.signInToCheckout', 'Sign in to check out')}
          </Button>
          {signedIn ? (
            <Button fullWidth sx={{ mt: 1 }} onClick={() => navigate('/cart')}>
              {t('cart.viewCart', 'View Cart')}
            </Button>
          ) : null}
        </>
      )}
    </Paper>
  );
}
