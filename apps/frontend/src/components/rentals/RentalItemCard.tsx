import {
  AssignmentTurnedInOutlined,
  Business,
  InfoOutlined,
  LocationOn as LocationOnIcon,
  Verified,
} from '@mui/icons-material';
import {
  Box,
  Button,
  Card,
  CardActionArea,
  CardContent,
  CardMedia,
  Chip,
  Stack,
  Typography,
} from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import type { RentalListingRow } from '../../hooks/useRentalListings';
import { formatCatalogMoney } from '../../utils/rentalRequestDisplay';
import { withRateUnit } from '../../utils/rentals/moneyRateUnit';
import { fromHourlyPrice, pickerLang } from '../../utils/rentalDayHoursCopy';
import { formatRentalDay } from '../../utils/rentalRequestFormat';
import { swiftRadius } from '../../theme/themeUtils';

function formatLocationAddressLines(
  addr: RentalListingRow['business_location']['address'] | undefined
): { line1: string; line2: string } {
  const line1 = [addr?.address_line_1, addr?.address_line_2]
    .filter(Boolean)
    .join(', ');
  const line2 = [addr?.city, addr?.state, addr?.postal_code, addr?.country]
    .filter(Boolean)
    .join(' · ');
  return { line1, line2 };
}

export interface RentalCardAvailability {
  available: boolean | null;
  nextAvailableDate: string | null;
  totalForDates: number | null;
  dayCount: number | null;
  rangeLabel: string | null;
  /** Every unit is out on a started rental; shown when no dates are picked. */
  hasOngoingRental?: boolean;
}

export interface RentalItemCardProps {
  listing: RentalListingRow;
  onViewDetails: () => void;
  onRequestRental: () => void;
  variant?: 'hourly' | 'daily';
  availability?: RentalCardAvailability;
}

export const RentalItemCard: React.FC<RentalItemCardProps> = ({
  listing,
  onViewDetails,
  onRequestRental,
  variant = 'hourly',
  availability,
}) => {
  const { t, i18n } = useTranslation();
  if (variant === 'daily') {
    return (
      <DailyRentalCard
        listing={listing}
        onOpen={onViewDetails}
        locale={i18n.language}
        availability={availability}
        perDay={t('rentals.catalog.perDayShort', '/ day')}
        inspectionLabel={t('rentals.catalog.inspection', 'Inspection')}
        freeLabel={(range) => t('rentals.catalog.freeRange', 'Available {{range}}', { range })}
        waitLabel={(date) => t('rentals.catalog.availableFrom', 'Available from {{date}}', { date })}
        outLabel={t('rentals.searchFirst.currentlyOut', 'Currently rented out · see dates')}
        totalLabel={(amount, count) =>
          t('rentals.catalog.totalFor', 'Total · {{amount}} for {{count}} days', { amount, count })
        }
      />
    );
  }
  const item = listing.rental_item;
  const images = item.rental_item_images ?? [];
  const firstImg = images[0];
  const imgUrl = firstImg?.image_url;
  const addr = listing.business_location.address;
  const { line1, line2 } = formatLocationAddressLines(addr);
  const dailyOnly = listing.offers_hourly === false && listing.offers_daily !== false;
  const rawPrice = dailyOnly ? listing.base_price_per_day : listing.base_price_per_hour;
  const parsedPrice = typeof rawPrice === 'string' ? parseFloat(rawPrice) : Number(rawPrice);
  const price = Number.isNaN(parsedPrice)
    ? `${rawPrice} ${item.currency}`
    : formatCatalogMoney(parsedPrice, item.currency, i18n.language);
  const hasRoute =
    Boolean(listing.distance_text?.trim()) &&
    Boolean(listing.duration_text?.trim());

  return (
    <Card
      sx={{
        height: '100%',
        width: '100%',
        maxWidth: { xs: 'none', sm: 400 },
        mx: { xs: 0, sm: 'auto' },
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
        border: '1px solid',
        borderColor: 'divider',
        boxShadow: 'none',
        '&:hover': {
          transform: 'translateY(-4px)',
          boxShadow: '0 12px 24px rgba(0,0,0,0.12)',
          borderColor: 'primary.main',
        },
      }}
    >
      <Box
        sx={{
          width: '100%',
          height: 240,
          flexShrink: 0,
          overflow: 'hidden',
          position: 'relative',
          bgcolor: 'grey.300',
        }}
      >
        {imgUrl ? (
          <CardMedia
            component="img"
            height="240"
            image={imgUrl}
            alt={firstImg?.alt_text || item.name}
            loading="lazy"
            sx={{
              objectFit: 'cover',
              width: '100%',
              height: '100%',
              transition: 'transform 0.3s ease',
              '.MuiCard-root:hover &': { transform: 'scale(1.05)' },
            }}
          />
        ) : (
          <Stack
            alignItems="center"
            justifyContent="center"
            sx={{ height: '100%', px: 2 }}
          >
            <Typography variant="body2" color="text.secondary" textAlign="center">
              {t('rentals.noImage', 'No image')}
            </Typography>
          </Stack>
        )}
        <Chip
          label={item.rental_category.name}
          size="small"
          color="primary"
          sx={{
            position: 'absolute',
            top: 12,
            left: 12,
            fontWeight: 700,
            fontSize: '0.7rem',
          }}
        />
        <Box
          sx={{
            position: 'absolute',
            bottom: 12,
            left: 12,
            bgcolor: 'rgba(255, 255, 255, 0.95)',
            backdropFilter: 'blur(8px)',
            px: 2,
            py: 1,
            borderRadius: 2,
            boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
          }}
        >
          <Typography variant="subtitle1" fontWeight={800} color="primary.main">
            {withRateUnit(
              price,
              dailyOnly ? t('rentals.catalog.perDayShort', '/ day') : t('rentals.perHour', '/ hour')
            )}
          </Typography>
        </Box>
      </Box>

      <CardContent
        sx={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          p: 2,
          '&:last-child': { pb: 2 },
        }}
      >
        <Typography
          variant="h6"
          component="h2"
          sx={{
            fontWeight: 700,
            fontSize: '1.05rem',
            lineHeight: 1.35,
            mb: 0.75,
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
            minHeight: '2.7em',
          }}
        >
          {item.name}
        </Typography>

        {item.description?.trim() ? (
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{
              mb: 1,
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
              lineHeight: 1.55,
              overflowWrap: 'anywhere',
            }}
          >
            {item.description.trim()}
          </Typography>
        ) : null}

        <Box sx={{ mb: 1 }}>
          <Box
            sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexWrap: 'wrap' }}
          >
            <Business fontSize="small" color="primary" />
            <Typography
              variant="caption"
              fontWeight="medium"
              sx={{ fontSize: '0.75rem' }}
            >
              {item.business.name}
            </Typography>
            {item.business.is_verified ? (
              <Verified fontSize="small" color="success" sx={{ ml: -0.25 }} />
            ) : null}
          </Box>
        </Box>

        <Stack direction="row" alignItems="flex-start" gap={0.5} sx={{ mb: 1, minWidth: 0 }}>
          <LocationOnIcon sx={{ fontSize: 18, color: 'text.secondary', flexShrink: 0, mt: 0.15 }} />
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="caption" fontWeight={700} color="text.primary" display="block">
              {listing.business_location.name}
            </Typography>
            {line1 ? (
              <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.25 }}>
                {line1}
              </Typography>
            ) : null}
            {line2 ? (
              <Typography variant="caption" color="text.secondary" display="block">
                {line2}
              </Typography>
            ) : null}
          </Box>
        </Stack>

        {hasRoute ? (
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ fontSize: '0.7rem', mb: 1.5, display: 'block' }}
          >
            {t('rentals.routeFromYou', '{{distance}} • {{duration}} from you', {
              distance: listing.distance_text,
              duration: listing.duration_text,
            })}
          </Typography>
        ) : null}

        <Stack direction="column" spacing={1.25} sx={{ mt: 'auto' }}>
          <Button
            variant="contained"
            fullWidth
            size="medium"
            onClick={(e) => {
              e.stopPropagation();
              onRequestRental();
            }}
            sx={{ minHeight: 44, fontWeight: 700, borderRadius: 2 }}
          >
            {t('rentals.catalog.requestRentalCta', 'Request rental')}
          </Button>
          <Button
            variant="outlined"
            fullWidth
            size="medium"
            startIcon={<InfoOutlined />}
            onClick={(e) => {
              e.stopPropagation();
              onViewDetails();
            }}
            sx={{ minHeight: 44, fontWeight: 600, borderRadius: 2 }}
          >
            {t('rentals.catalog.viewDetails', 'View details')}
          </Button>
        </Stack>
      </CardContent>
    </Card>
  );
};

function DailyRentalCard({
  listing,
  onOpen,
  locale,
  availability,
  perDay,
  inspectionLabel,
  freeLabel,
  waitLabel,
  outLabel,
  totalLabel,
}: {
  listing: RentalListingRow;
  onOpen: () => void;
  locale: string;
  availability?: RentalCardAvailability;
  perDay: string;
  inspectionLabel: string;
  freeLabel: (range: string) => string;
  waitLabel: (date: string) => string;
  outLabel: string;
  totalLabel: (amount: string, count: number) => string;
}) {
  const item = listing.rental_item;
  const image = item.rental_item_images?.[0]?.image_url;
  // Hourly-only listings have no day price: show "from 3 000 FCFA / h" and no day total.
  const hourlyOnly = listing.offers_daily === false;
  const price = hourlyOnly
    ? fromHourlyPrice(Number(listing.base_price_per_hour) || 0, item.currency, pickerLang(locale))
    : withRateUnit(formatCatalogMoney(Number(listing.base_price_per_day) || 0, item.currency, locale), perDay);
  const place = catalogPlace(listing);
  const total =
    !hourlyOnly &&
    availability?.available && availability.totalForDates != null && availability.dayCount
      ? totalLabel(formatCatalogMoney(availability.totalForDates, item.currency, locale), availability.dayCount)
      : null;
  return (
    <Card sx={{ width: '100%', height: '100%', borderRadius: swiftRadius.card, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
      <CardActionArea onClick={onOpen} sx={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'stretch', justifyContent: 'flex-start' }}>
        <Box sx={{ position: 'relative' }}>
          <CardMedia
            component="div"
            sx={{ height: 168, background: image ? undefined : photoWash(item.rental_category?.name) }}
            image={image || undefined}
          />
          {listing.inspection_enabled ? (
            <Chip
              icon={<AssignmentTurnedInOutlined sx={{ color: '#fff !important' }} />}
              label={inspectionLabel}
              size="small"
              sx={{ position: 'absolute', top: 12, left: 12, bgcolor: 'rgba(15,23,42,0.72)', color: '#fff' }}
            />
          ) : null}
          <Chip label={price} sx={{ position: 'absolute', left: 12, bottom: 12, bgcolor: '#fff', fontWeight: 700 }} />
        </Box>
        <CardContent>
          <Typography variant="subtitle1" fontWeight={700}>{item.name}</Typography>
          {place ? <Typography variant="body2" color="text.secondary">{place}</Typography> : null}
          {availability?.available && availability.rangeLabel ? (
            <Chip label={freeLabel(availability.rangeLabel)} size="small" sx={freeChipSx} />
          ) : null}
          {availability?.available === false ? (
            <Chip label={waitLabel(formatRentalDay(availability.nextAvailableDate ?? '', locale))} size="small" sx={waitChipSx} />
          ) : null}
          {availability?.available == null && availability?.hasOngoingRental ? (
            <Chip label={outLabel} size="small" sx={waitChipSx} data-testid="rental-currently-out" />
          ) : null}
          {total ? <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>{total}</Typography> : null}
        </CardContent>
      </CardActionArea>
    </Card>
  );
}

const freeChipSx = {
  mt: 1,
  alignSelf: 'flex-start',
  height: 'auto',
  bgcolor: '#DCF5E5',
  color: '#085C2C',
  fontWeight: 700,
  '& .MuiChip-label': { whiteSpace: 'normal', lineHeight: 1.3, py: 0.5 },
};

const waitChipSx = {
  mt: 1,
  alignSelf: 'flex-start',
  height: 'auto',
  bgcolor: '#FEF3C7',
  color: '#92400E',
  '& .MuiChip-label': { whiteSpace: 'normal', lineHeight: 1.3, py: 0.5 },
};

function catalogPlace(listing: RentalListingRow): string {
  const business = listing.business_location?.name || listing.rental_item.business?.name || '';
  const city = listing.business_location?.address?.city || '';
  if (business && city && !business.toLowerCase().includes(city.toLowerCase())) return `${business}, ${city}`;
  return business || city;
}

function photoWash(category?: string): string {
  const name = (category || '').toLowerCase();
  if (/camera|photo|appareil/.test(name)) return 'linear-gradient(160deg,#16325c,#2f6fed)';
  if (/sound|audio|sono/.test(name)) return 'linear-gradient(160deg,#c2410c,#f97316)';
  if (/tool|outil/.test(name)) return 'linear-gradient(160deg,#047857,#34d399)';
  return 'linear-gradient(160deg,#1d4ed8,#38bdf8)';
}
