import React, { useId } from 'react';
import {
  Box,
  CircularProgress,
  Typography,
  alpha,
  useTheme,
} from '@mui/material';
import {
  AccessTime,
  AccountBalanceWalletOutlined,
  Check,
  LocalShippingOutlined,
  PlaceOutlined,
  RestaurantOutlined,
  ShoppingBagOutlined,
  StorefrontOutlined,
  WarningAmberOutlined,
} from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import { FULFILLMENT_CARDS_KEY } from '../../utils/fulfillmentCards';

export type CheckoutFulfillmentIcon =
  | 'store'
  | 'truck'
  | 'restaurant'
  | 'bag'
  | 'clock'
  | 'place'
  | 'wallet'
  | 'warning';

export interface CheckoutFulfillmentLine {
  icon: CheckoutFulfillmentIcon;
  text: string;
  tone?: 'warning' | 'payment';
}

export interface CheckoutFulfillmentCard {
  key: string;
  icon: CheckoutFulfillmentIcon;
  title: string;
  benefit: string;
  price?: string;
  priceIsProminent?: boolean;
  free?: boolean;
  loading?: boolean;
  lines: CheckoutFulfillmentLine[];
  selected: boolean;
  onSelect: () => void;
}

const icons = {
  store: StorefrontOutlined,
  truck: LocalShippingOutlined,
  restaurant: RestaurantOutlined,
  bag: ShoppingBagOutlined,
  clock: AccessTime,
  place: PlaceOutlined,
  wallet: AccountBalanceWalletOutlined,
  warning: WarningAmberOutlined,
};

function Icon({ name, size }: { name: CheckoutFulfillmentIcon; size: number }) {
  const Component = icons[name];
  return <Component aria-hidden="true" sx={{ fontSize: size }} />;
}

export function CheckoutFulfillmentCards({
  cards,
  disabled = false,
  children,
}: {
  cards: CheckoutFulfillmentCard[];
  disabled?: boolean;
  children?: React.ReactNode;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const id = useId();
  const dark = theme.palette.mode === 'dark';
  const primary = dark ? '#8AB4F8' : '#0A4FB5';
  const selectedText = dark ? '#8AB4F8' : '#083A86';
  const text = dark ? theme.palette.text.primary : '#0F172A';
  const secondary = dark ? theme.palette.text.secondary : '#64748B';
  const green = dark ? theme.palette.success.light : '#0B7A3B';

  return (
    <Box
      component="section"
      data-testid="checkout-fulfillment-cards"
      sx={{
        p: { xs: 1.25, sm: 2.5 },
        borderRadius: 3,
        border: '1px solid',
        borderColor: 'divider',
        bgcolor: 'background.paper',
        minWidth: 0,
      }}
    >
      <Typography
        id={id + '-title'}
        component="h2"
        sx={{
          fontSize: { xs: '1.25rem', sm: '1.5rem' },
          fontWeight: 700,
          color: dark ? text : '#0B2E6F',
        }}
      >
        {t(FULFILLMENT_CARDS_KEY + '.title', 'Pickup or delivery?')}
      </Typography>
      <Typography
        id={id + '-subtitle'}
        variant="body2"
        sx={{ color: secondary, mt: 0.25, mb: 1.5 }}
      >
        {t(
          FULFILLMENT_CARDS_KEY + '.subtitle',
          'Compare cost and timing before you continue.'
        )}
      </Typography>
      <Box
        role="radiogroup"
        aria-labelledby={id + '-title'}
        aria-describedby={id + '-subtitle'}
        aria-disabled={disabled || undefined}
        sx={{
          display: 'grid',
          gridTemplateColumns: {
            xs: 'repeat(2, minmax(0, 1fr))',
            sm: 'repeat(' + Math.max(cards.length, 1) + ', minmax(0, 1fr))',
          },
          gap: { xs: 1, sm: 2 },
          '@media (max-width: 319px)': {
            gridTemplateColumns: 'minmax(0, 1fr)',
          },
        }}
      >
        {cards.map((card, index) => (
          <Box
            component="label"
            key={card.key}
            data-testid={'fulfillment-card-' + card.key}
            sx={{
              position: 'relative',
              display: 'flex',
              flexDirection: 'column',
              minWidth: 0,
              p: { xs: 1.25, sm: 2.5 },
              border: '2px solid',
              borderColor: card.selected
                ? primary
                : dark
                ? 'divider'
                : '#C8C3BB',
              borderRadius: '16px',
              bgcolor: card.selected
                ? alpha('#0A4FB5', dark ? 0.24 : 0.1)
                : 'background.paper',
              cursor: disabled ? 'default' : 'pointer',
              opacity: disabled && !card.selected ? 0.65 : 1,
              overflowWrap: 'anywhere',
              '@media (min-width: 320px) and (max-width: 599.95px)': {
                gridColumn: index === 2 ? '1 / -1' : 'auto',
              },
              '&:hover': { borderColor: disabled ? undefined : primary },
              '&:has(input:focus-visible)': {
                outline: '3px solid ' + primary,
                outlineOffset: '2px',
              },
            }}
          >
            <Box
              component="input"
              type="radio"
              name={id + '-fulfillment'}
              value={card.key}
              checked={card.selected}
              disabled={disabled}
              aria-labelledby={id + '-' + card.key + '-content'}
              onChange={() => {
                if (!disabled) card.onSelect();
              }}
              sx={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                m: 0,
                opacity: 0,
                cursor: disabled ? 'default' : 'pointer',
                zIndex: 1,
              }}
            />
            <Box
              id={id + '-' + card.key + '-content'}
              sx={{ display: 'flex', flexDirection: 'column', flex: 1 }}
            >
              <Box
                sx={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 1,
                  mb: 1.5,
                }}
              >
                <Box
                  sx={{
                    width: { xs: 40, sm: 48 },
                    height: { xs: 40, sm: 48 },
                    borderRadius: '12px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    bgcolor: card.selected
                      ? '#0A4FB5'
                      : dark
                      ? 'background.default'
                      : '#FAF9F7',
                    color: card.selected ? '#fff' : primary,
                  }}
                >
                  <Icon name={card.icon} size={26} />
                </Box>
                <Box
                  aria-hidden="true"
                  sx={{
                    width: 22,
                    height: 22,
                    flexShrink: 0,
                    borderRadius: '50%',
                    border: card.selected ? 'none' : '1.5px solid',
                    borderColor: secondary,
                    bgcolor: card.selected ? '#0A4FB5' : 'transparent',
                    color: '#fff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {card.selected ? <Check sx={{ fontSize: 16 }} /> : null}
                </Box>
              </Box>
              <Typography
                component="span"
                sx={{
                  display: 'block',
                  fontSize: { xs: '1rem', sm: '1.2rem' },
                  lineHeight: 1.3,
                  fontWeight: 700,
                  color: card.selected ? selectedText : text,
                }}
              >
                {card.title}{' '}
              </Typography>
              <Typography
                component="span"
                variant="body2"
                sx={{ display: 'block', color: secondary, mb: 1.5 }}
              >
                {card.benefit}{' '}
              </Typography>
              <Box
                sx={{
                  borderTop: '1px solid',
                  borderColor: 'divider',
                  pt: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 1,
                }}
              >
                {card.price ? (
                  <Box
                    sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}
                  >
                    {card.loading ? (
                      <CircularProgress size={14} aria-hidden="true" />
                    ) : null}
                    <Typography
                      component="span"
                      sx={{
                        fontSize: { xs: '0.8125rem', sm: '1rem' },
                        lineHeight: 1.35,
                        fontWeight: card.priceIsProminent ? 700 : 500,
                        color: card.free
                          ? green
                          : card.priceIsProminent
                          ? text
                          : secondary,
                      }}
                    >
                      {card.price}{' '}
                    </Typography>
                  </Box>
                ) : null}
                {card.lines.map((line) => (
                  <Box
                    key={line.icon + line.text}
                    sx={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 0.75,
                      color:
                        line.tone === 'warning'
                          ? dark
                            ? theme.palette.warning.light
                            : '#7A5200'
                          : line.tone === 'payment'
                          ? selectedText
                          : secondary,
                    }}
                  >
                    <Box
                      component="span"
                      sx={{ display: 'flex', flexShrink: 0, pt: '2px' }}
                    >
                      <Icon name={line.icon} size={16} />
                    </Box>
                    <Typography
                      component="span"
                      sx={{
                        fontSize: { xs: '0.8125rem', sm: '0.9rem' },
                        lineHeight: 1.4,
                        fontWeight: line.tone === 'payment' ? 600 : 400,
                      }}
                    >
                      {line.text}{' '}
                    </Typography>
                  </Box>
                ))}
              </Box>
            </Box>
          </Box>
        ))}
      </Box>
      {children}
    </Box>
  );
}
