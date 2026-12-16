import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import { BOOKING_CLOCK, formatZonedWhen } from '../../utils/rentals/rentalStartWindow';
import {
  type BufferBookingFields,
  graceEndIso,
  hasHourlyLateFees,
  reportedReturnTiming,
  type ReturnGraceState,
  returnGraceHours,
  returnGraceState,
} from '../../utils/rentals/rentalBuffers';

interface Props {
  booking: BufferBookingFields & { status: string };
  timeZone: string;
  now?: number;
}

type Translate = (key: string, fallback: string, vars?: Record<string, string | number>) => string;

const IN_PROGRESS = new Set(['active', 'awaiting_return']);
const ICONS: Record<ReturnGraceState, keyof typeof MaterialCommunityIcons.glyphMap> = {
  due: 'alarm-check',
  grace: 'timer-sand',
  overdue: 'alert-outline',
};

function lines(state: ReturnGraceState, due: string, graceEnd: string, hours: number, t: Translate, lateFees: boolean) {
  if (state === 'due') {
    return {
      title: t('rentals.grace.returnBy', 'Return by {{due}}', { due }),
      sub: hours > 0 ? t('rentals.grace.graceUntil', '+ {{hours}}h grace until {{graceEnd}}', { hours, graceEnd }) : '',
    };
  }
  if (state === 'grace') {
    return {
      title: t('rentals.grace.windowUntil', 'Grace window until {{graceEnd}}', { graceEnd }),
      sub: lateFees ? t('rentals.grace.noFeeNow', 'No late fee if returned now') : '',
    };
  }
  return {
    title: t('rentals.grace.overdueSince', 'Overdue since {{graceEnd}}', { graceEnd }),
    sub: lateFees
      ? t('rentals.grace.lateFees', 'Hourly late fees apply until the return is confirmed.')
      : t('rentals.grace.overdueNoFee', 'Please return the item as soon as you can.'),
  };
}

/** Return due → grace → overdue for a booking with a frozen return buffer. */
export function ReturnGraceNotice({ booking, timeZone, now }: Props) {
  const { t, i18n } = useTranslation();
  const { colors, typography, spacing, borderRadius } = useTheme();
  const state = returnGraceState(booking, now ?? Date.now(), timeZone);
  if (!state || !IN_PROGRESS.has(booking.status) || booking.renter_reported_returned_at) return null;
  const when = (iso: string) => formatZonedWhen(iso, BOOKING_CLOCK, i18n.language, timeZone);
  const due = when(booking.return_due_at || booking.end_at || '');
  const graceEnd = graceEndIso(booking);
  const copy = lines(state, due, graceEnd ? when(graceEnd) : due, returnGraceHours(booking), t as Translate, hasHourlyLateFees(booking));
  const tone = state === 'due' ? colors.info : state === 'grace' ? colors.warning : colors.error;
  return (
    <View
      testID={`return-grace-${state}`}
      style={[styles.row, { backgroundColor: tone.main + '14', borderColor: tone.main + '44', borderRadius: borderRadius.lg, padding: spacing.md, gap: spacing.sm }]}
    >
      <MaterialCommunityIcons name={ICONS[state]} size={22} color={tone.dark ?? tone.main} />
      <View style={styles.text}>
        <Text style={[typography.body1, { color: colors.text.primary, fontWeight: '700' }]}>{copy.title}</Text>
        {copy.sub ? <Text style={[typography.body2, { color: colors.text.secondary }]}>{copy.sub}</Text> : null}
      </View>
    </View>
  );
}

/** Business view: where the renter's own return report sits against due and the grace end. */
export function ReportedReturnTimingChip({ booking, timeZone }: Props) {
  const { t } = useTranslation();
  const { colors, typography } = useTheme();
  const timing = reportedReturnTiming(booking, timeZone);
  if (!timing) return null;
  const lateFees = hasHourlyLateFees(booking);
  const late = timing.kind === 'pastGrace';
  const label =
    timing.kind === 'onTime'
      ? t('rentals.grace.returnedOnTime', 'Returned on time')
      : timing.kind === 'inGrace'
        ? lateFees
          ? t('rentals.grace.withinGrace', 'Within {{hours}}h grace · no late fee', { hours: timing.hours })
          : t('rentals.grace.withinGraceNoFee', 'Within {{hours}}h grace', { hours: timing.hours })
        : lateFees
          ? t('rentals.grace.pastGrace', '{{hours}}h past grace · late fee applies', { hours: timing.hours })
          : t('rentals.grace.pastGraceNoFee', '{{hours}}h past grace', { hours: timing.hours });
  const tone = late ? colors.warning : colors.success;
  return (
    <View testID="reported-return-timing" style={[styles.chip, { backgroundColor: tone.main + '22' }]}>
      <Text style={[typography.caption, { color: tone.dark ?? tone.main, fontWeight: '700' }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', borderWidth: 1, marginBottom: 12 },
  text: { flex: 1, gap: 2 },
  chip: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, marginTop: 4 },
});
