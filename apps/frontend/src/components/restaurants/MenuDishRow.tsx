import RestaurantOutlinedIcon from '@mui/icons-material/RestaurantOutlined';
import AddIcon from '@mui/icons-material/Add';
import RemoveIcon from '@mui/icons-material/Remove';
import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';
import { dishBuyerPrice, type RestaurantDish, type RestaurantOrderMode } from '../../types/restaurants';
import { formatNextOpening } from '../../utils/foodAvailability';
import { formatMoney } from '../../utils/money';

const TILE_COLORS = ['#FFF4D6', '#FDE8D7', '#E3F1FB', '#E6F4EA', '#FCE7EF'];

function tileColor(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i += 1) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return TILE_COLORS[h % TILE_COLORS.length];
}

/** One menu line: name, description, buyer price for the chosen mode, photo and add control. */
export default function MenuDishRow({
  dish,
  mode,
  quantity,
  canOrder,
  onAdd,
  onRemove,
}: {
  dish: RestaurantDish;
  mode: RestaurantOrderMode;
  quantity: number;
  canOrder: boolean;
  onAdd: (dish: RestaurantDish) => void;
  onRemove: (dish: RestaurantDish) => void;
}) {
  const { t, i18n } = useTranslation();
  const { price, original } = dishBuyerPrice(dish, mode);
  const currency = dish.currency || 'XAF';
  const availability = dish.food_availability;
  const unavailable = availability?.is_available_now === false;
  const canAdd = canOrder && !unavailable;
  const nextOpening = formatNextOpening(
    availability?.next_opening_at,
    availability?.timezone,
    i18n.language
  );
  return (
    <Box
      sx={{
        display: 'flex',
        gap: 1.5,
        py: 1.5,
        borderBottom: 1,
        borderColor: 'divider',
        alignItems: 'stretch',
      }}
    >
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography fontWeight={800} sx={{ overflowWrap: 'anywhere' }}>
          {dish.name}
        </Typography>
        {dish.description ? (
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}
          >
            {dish.description}
          </Typography>
        ) : null}
        {unavailable ? (
          <Typography variant="body2" color="warning.dark" sx={{ mt: 0.5 }}>
            {availability?.is_marked_unavailable_today
              ? t('restaurants.soldOutToday', 'Sold out for today')
              : nextOpening
                ? t('restaurants.availableAgain', 'Available again {{when}}', {
                    when: nextOpening,
                  })
                : t('restaurants.notAvailableNow', 'Not available right now')}
          </Typography>
        ) : null}
        {price != null ? (
          <Box sx={{ display: 'flex', gap: 1, alignItems: 'baseline', mt: 0.5 }}>
            <Typography fontWeight={800} sx={{ color: '#0A4FB5' }}>
              {formatMoney(price, currency)}
            </Typography>
            {original != null && original > price ? (
              <Typography variant="body2" color="text.secondary" sx={{ textDecoration: 'line-through' }}>
                {formatMoney(original, currency)}
              </Typography>
            ) : null}
          </Box>
        ) : null}
      </Box>
      <Box sx={{ position: 'relative', width: { xs: 88, sm: 104 }, flexShrink: 0 }}>
        <Box
          sx={{
            width: '100%',
            aspectRatio: '1 / 1',
            borderRadius: 2,
            overflow: 'hidden',
            bgcolor: tileColor(dish.inventory_item_id),
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {dish.image_url ? (
            <Box component="img" src={dish.image_url} alt="" loading="lazy" sx={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          ) : (
            <RestaurantOutlinedIcon aria-hidden sx={{ fontSize: 32, color: '#B45309', opacity: 0.55 }} />
          )}
        </Box>
        {canOrder && (canAdd || quantity > 0) ? (
          quantity > 0 ? (
            <Box
              sx={{
                position: 'absolute',
                right: -6,
                bottom: -6,
                display: 'flex',
                alignItems: 'center',
                bgcolor: '#0A4FB5',
                color: '#fff',
                borderRadius: 999,
                boxShadow: 2,
              }}
            >
              <IconButton size="small" sx={{ color: '#fff' }} onClick={() => onRemove(dish)} aria-label={t('restaurants.removeOne', 'Remove one {{name}}', { name: dish.name })}>
                <RemoveIcon fontSize="small" />
              </IconButton>
              <Typography component="span" fontWeight={800} sx={{ minWidth: 16, textAlign: 'center' }} aria-live="polite">
                {quantity}
              </Typography>
              <IconButton size="small" sx={{ color: '#fff' }} disabled={!canAdd} onClick={() => onAdd(dish)} aria-label={t('restaurants.addOne', 'Add one {{name}}', { name: dish.name })}>
                <AddIcon fontSize="small" />
              </IconButton>
            </Box>
          ) : (
            <IconButton
              size="small"
              onClick={() => onAdd(dish)}
              aria-label={t('restaurants.addDish', 'Add {{name}} to your order', { name: dish.name })}
              sx={{
                position: 'absolute',
                right: -6,
                bottom: -6,
                bgcolor: '#fff',
                color: '#0A4FB5',
                border: '1px solid #0A4FB5',
                boxShadow: 1,
                '&:hover': { bgcolor: '#E8F0FC' },
              }}
            >
              <AddIcon fontSize="small" />
            </IconButton>
          )
        ) : null}
      </Box>
    </Box>
  );
}
