import { useEffect, useState } from 'react';
import { Box, Typography, type SxProps, type Theme } from '@mui/material';
import { useTranslation } from 'react-i18next';
import {
  PRESENCE_TICK_MS,
  checkoutDelayNotes,
  type CheckoutPresenceGroup,
  mayDelayConfirmation,
  presenceCopy,
  presenceLabel,
  visiblePresence,
  type MerchantPresence,
  type PresenceCopy,
  type MerchantPresenceSurface,
} from '../../utils/merchantPresence';

export function usePresenceCopy() {
  const { t } = useTranslation();
  return (copy: PresenceCopy): string => t(copy.key, copy.fallback, copy.options) as string;
}

/** Current presence for a surface, aged once a minute on the device. */
export function useMerchantPresence(
  raw: MerchantPresence | null | undefined,
  surface: MerchantPresenceSurface = 'store'
): { state: MerchantPresence['state']; label: string } | null {
  const copy = usePresenceCopy();
  const [, setTick] = useState(0);
  const present = Boolean(raw);
  useEffect(() => {
    if (!present) return undefined;
    const id = setInterval(() => setTick((n) => n + 1), PRESENCE_TICK_MS);
    return () => clearInterval(id);
  }, [present]);
  const presence = visiblePresence(raw, surface);
  return presence ? { state: presence.state, label: copy(presenceLabel(presence)) } : null;
}

/** Secondary line under open/closed. The dot is decorative; the text carries the meaning. */
export function MerchantPresenceLine({
  presence,
  surface = 'store',
  sx,
}: {
  presence: MerchantPresence | null | undefined;
  surface?: MerchantPresenceSurface;
  sx?: SxProps<Theme>;
}) {
  const current = useMerchantPresence(presence, surface);
  if (!current) return null;
  return (
    <Box
      data-testid="merchant-presence"
      sx={[{ display: 'flex', alignItems: 'center', gap: 0.75 }, ...(Array.isArray(sx) ? sx : [sx])]}
    >
      <Box
        component="span"
        aria-hidden
        sx={{
          width: 8,
          height: 8,
          flexShrink: 0,
          borderRadius: '50%',
          bgcolor: current.state === 'online' ? 'success.main' : 'text.disabled',
        }}
      />
      <Typography variant="body2" color="text.secondary" component="span">
        {current.label}
      </Typography>
    </Box>
  );
}

/** Soft heads-up for long-inactive stores. Never blocks ordering. */
export function MerchantDelayNote({
  source,
  sx,
}: {
  source: { may_delay_confirmation?: boolean | null } | null | undefined;
  sx?: SxProps<Theme>;
}) {
  const copy = usePresenceCopy();
  if (!mayDelayConfirmation(source)) return null;
  return (
    <Typography variant="body2" color="text.secondary" data-testid="merchant-delay-note" sx={sx}>
      {copy(presenceCopy('delayNote'))}
    </Typography>
  );
}

export function CheckoutDelayNotes({
  groups,
  sx,
}: {
  groups: CheckoutPresenceGroup[] | null | undefined;
  sx?: SxProps<Theme>;
}) {
  const copy = usePresenceCopy();
  const notes = checkoutDelayNotes(groups);
  if (!notes.length) return null;
  const text = copy(presenceCopy('delayNote'));
  return (
    <>
      {notes.map((n, i) => (
        <Typography key={i} variant="body2" color="text.secondary" data-testid="merchant-delay-note" sx={sx}>
          {n.storeName ? `${n.storeName} · ${text}` : text}
        </Typography>
      ))}
    </>
  );
}
