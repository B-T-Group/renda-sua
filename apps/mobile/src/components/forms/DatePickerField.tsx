import { useState } from 'react';
import {
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { Button, Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../contexts/ThemeContext';
import {
  monthTitle,
  pickerLang,
  weekStart,
  weekdayHeads,
  type PickerLang,
} from '../../utils/rentals/dayHoursCopy';
import { monthGrid } from '../../utils/rentals/dayHoursPicker';
import { AppModal } from '../common/AppModal';

export function localToday(now: Date = new Date()): string {
  return keyOf(now.getFullYear(), now.getMonth(), now.getDate());
}

function keyOf(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month + 1).padStart(
    2,
    '0'
  )}-${String(day).padStart(2, '0')}`;
}

function monthName(month: number, lang: PickerLang): string {
  return monthTitle(2000, month, lang).replace(/ 2000$/, '');
}

export function formatPickedDate(value: string, lang: PickerLang): string {
  const [year, month, day] = value.split('-').map(Number);
  const name = monthName(month - 1, lang);
  return lang === 'fr'
    ? `${day} ${name.toLowerCase()} ${year}`
    : `${name} ${day}, ${year}`;
}

type Props = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  testID: string;
};

/** Single-date picker built with existing components, so it works on iOS and Android via OTA. */
export function DatePickerField(props: Props) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const lang = pickerLang(i18n.language);
  const display = props.value
    ? formatPickedDate(props.value, lang)
    : t('agentContract.chooseDate', 'Choose a date');

  return (
    <>
      <Pressable
        testID={props.testID}
        accessibilityRole="button"
        accessibilityLabel={`${props.label}, ${display}`}
        onPress={() => {
          Keyboard.dismiss();
          setOpen(true);
        }}
        style={[
          styles.field,
          { borderColor: colors.border, backgroundColor: colors.surface },
        ]}
      >
        <View style={styles.fieldText}>
          <Text variant="labelMedium" style={{ color: colors.text.secondary }}>
            {props.label}
          </Text>
          <Text
            variant="bodyLarge"
            style={{
              color: props.value ? colors.text.primary : colors.text.secondary,
            }}
          >
            {display}
          </Text>
        </View>
        <MaterialCommunityIcons
          name="calendar-blank-outline"
          size={22}
          color={colors.primary.main}
        />
      </Pressable>
      {open ? (
        <DatePickerDialog
          {...props}
          lang={lang}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}

function DatePickerDialog(
  props: Props & { lang: PickerLang; onClose: () => void }
) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const today = localToday();
  let initial = props.value || today;
  if (props.min && initial < props.min) initial = props.min;
  if (props.max && initial > props.max) initial = props.max;

  const [month, setMonth] = useState(() => ({
    year: Number(initial.slice(0, 4)),
    month: Number(initial.slice(5, 7)) - 1,
  }));
  const [view, setView] = useState<'days' | 'months' | 'years'>('days');
  const [yearStart, setYearStart] = useState(month.year);
  const minYear = props.min ? Number(props.min.slice(0, 4)) : 1900;
  const maxYear = props.max
    ? Number(props.max.slice(0, 4))
    : Number(today.slice(0, 4)) + 100;

  const allowed = (key: string) =>
    (!props.min || key >= props.min) && (!props.max || key <= props.max);
  const monthAllowed = (year: number, m: number) => {
    const first = keyOf(year, m, 1);
    const last = keyOf(
      year,
      m,
      new Date(Date.UTC(year, m + 1, 0)).getUTCDate()
    );
    return (
      (!props.min || last >= props.min) && (!props.max || first <= props.max)
    );
  };

  const shiftMonth = (delta: number) => {
    const d = new Date(Date.UTC(month.year, month.month + delta, 1));
    setMonth({ year: d.getUTCFullYear(), month: d.getUTCMonth() });
  };
  const adjacentAllowed = (delta: number) => {
    const d = new Date(Date.UTC(month.year, month.month + delta, 1));
    const y = d.getUTCFullYear();
    return y >= minYear && y <= maxYear && monthAllowed(y, d.getUTCMonth());
  };

  const openYears = () => {
    let start = month.year - 5;
    if (start + 11 > maxYear) start = maxYear - 11;
    if (start < minYear) start = minYear;
    setYearStart(start);
    setView('years');
  };

  const cells = monthGrid(month.year, month.month, weekStart(props.lang));
  const weeks: Array<Array<string | null>> = [];
  for (let i = 0; i < cells.length; i += 7) {
    const week = cells.slice(i, i + 7);
    while (week.length < 7) week.push(null);
    weeks.push(week);
  }

  const previousLabel =
    view === 'years'
      ? t('agentContract.previousYears', 'Previous years')
      : view === 'months'
      ? t('agentContract.previousYear', 'Previous year')
      : t('agentContract.previousMonth', 'Previous month');
  const nextLabel =
    view === 'years'
      ? t('agentContract.nextYears', 'Next years')
      : view === 'months'
      ? t('agentContract.nextYear', 'Next year')
      : t('agentContract.nextMonth', 'Next month');

  const canPrevious =
    view === 'years'
      ? yearStart > minYear
      : view === 'months'
      ? month.year > minYear
      : adjacentAllowed(-1);
  const canNext =
    view === 'years'
      ? yearStart + 11 < maxYear
      : view === 'months'
      ? month.year < maxYear
      : adjacentAllowed(1);

  const navigate = (delta: number) => {
    if (view === 'years') {
      setYearStart((start) =>
        Math.max(
          minYear,
          Math.min(start + delta * 12, Math.max(minYear, maxYear - 11))
        )
      );
    } else if (view === 'months') {
      setMonth((current) => ({ ...current, year: current.year + delta }));
    } else {
      shiftMonth(delta);
    }
  };

  const header =
    view === 'years'
      ? `${Math.max(yearStart, minYear)} – ${Math.min(yearStart + 11, maxYear)}`
      : view === 'months'
      ? String(month.year)
      : monthTitle(month.year, month.month, props.lang);

  return (
    <AppModal
      visible
      transparent
      animationType="fade"
      onRequestClose={props.onClose}
    >
      <View style={styles.scrim}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={props.onClose}
          accessibilityRole="button"
          accessibilityLabel={t('agentContract.cancelDate', 'Cancel')}
        />
        <View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              paddingBottom: Math.max(insets.bottom, 16),
            },
          ]}
        >
          <ScrollView bounces={false} contentContainerStyle={styles.content}>
            <Text variant="titleLarge" style={{ color: colors.text.primary }}>
              {props.label}
            </Text>
            <View style={styles.header}>
              <Pressable
                testID="date-picker-previous"
                accessibilityRole="button"
                accessibilityLabel={previousLabel}
                accessibilityState={{ disabled: !canPrevious }}
                disabled={!canPrevious}
                onPress={() => navigate(-1)}
                style={[styles.arrow, !canPrevious && styles.disabled]}
              >
                <MaterialCommunityIcons
                  name="chevron-left"
                  size={26}
                  color={colors.text.primary}
                />
              </Pressable>
              <Pressable
                testID="date-picker-header"
                accessibilityRole="button"
                accessibilityLabel={`${header}, ${t(
                  'agentContract.chooseYear',
                  'Choose a year'
                )}`}
                onPress={openYears}
                style={styles.headerTitle}
              >
                <Text
                  variant="titleMedium"
                  style={{ color: colors.primary.main }}
                >
                  {header}
                </Text>
                <MaterialCommunityIcons
                  name="menu-down"
                  size={22}
                  color={colors.primary.main}
                />
              </Pressable>
              <Pressable
                testID="date-picker-next"
                accessibilityRole="button"
                accessibilityLabel={nextLabel}
                accessibilityState={{ disabled: !canNext }}
                disabled={!canNext}
                onPress={() => navigate(1)}
                style={[styles.arrow, !canNext && styles.disabled]}
              >
                <MaterialCommunityIcons
                  name="chevron-right"
                  size={26}
                  color={colors.text.primary}
                />
              </Pressable>
            </View>

            {view === 'days' ? (
              <View>
                <View style={styles.row}>
                  {weekdayHeads(props.lang).map((day, index) => (
                    <Text
                      key={index}
                      variant="labelMedium"
                      style={[styles.weekday, { color: colors.text.secondary }]}
                    >
                      {day}
                    </Text>
                  ))}
                </View>
                {weeks.map((week, index) => (
                  <View key={index} style={styles.row}>
                    {week.map((day, column) => {
                      if (!day)
                        return <View key={column} style={styles.dayCell} />;
                      const enabled = allowed(day);
                      const selected = day === props.value;
                      return (
                        <View key={day} style={styles.dayCell}>
                          <Pressable
                            testID={`date-picker-day-${day}`}
                            accessibilityRole="button"
                            accessibilityLabel={formatPickedDate(
                              day,
                              props.lang
                            )}
                            accessibilityState={{
                              disabled: !enabled,
                              selected,
                            }}
                            disabled={!enabled}
                            onPress={() => {
                              if (!enabled) return;
                              props.onChange(day);
                              props.onClose();
                            }}
                            style={[
                              styles.day,
                              day === today && {
                                borderColor: colors.primary.main,
                                borderWidth: 1,
                              },
                              selected && {
                                backgroundColor: colors.primary.main,
                              },
                              !enabled && styles.disabled,
                            ]}
                          >
                            <Text
                              style={{
                                color: selected
                                  ? colors.primary.contrast
                                  : colors.text.primary,
                              }}
                            >
                              {Number(day.slice(8, 10))}
                            </Text>
                          </Pressable>
                        </View>
                      );
                    })}
                  </View>
                ))}
              </View>
            ) : (
              <View style={styles.options}>
                {Array.from({ length: 12 }, (_, index) => {
                  const isYear = view === 'years';
                  const year = isYear ? yearStart + index : month.year;
                  const enabled = isYear
                    ? year >= minYear && year <= maxYear
                    : monthAllowed(year, index);
                  const selected = isYear
                    ? year === month.year
                    : index === month.month;
                  return (
                    <View key={index} style={styles.optionCell}>
                      <Pressable
                        testID={
                          isYear
                            ? `date-picker-year-${year}`
                            : `date-picker-month-${index + 1}`
                        }
                        accessibilityRole="button"
                        accessibilityState={{ disabled: !enabled, selected }}
                        disabled={!enabled}
                        onPress={() => {
                          if (isYear) {
                            setMonth((current) => ({ ...current, year }));
                            setView('months');
                          } else {
                            setMonth((current) => ({
                              ...current,
                              month: index,
                            }));
                            setView('days');
                          }
                        }}
                        style={[
                          styles.option,
                          selected && { backgroundColor: colors.primary.main },
                          !enabled && styles.disabled,
                        ]}
                      >
                        <Text
                          style={{
                            textAlign: 'center',
                            color: selected
                              ? colors.primary.contrast
                              : colors.text.primary,
                          }}
                        >
                          {isYear ? String(year) : monthName(index, props.lang)}
                        </Text>
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            )}
            <View style={styles.footer}>
              <Button testID="date-picker-cancel" onPress={props.onClose}>
                {t('agentContract.cancelDate', 'Cancel')}
              </Button>
            </View>
          </ScrollView>
        </View>
      </View>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  field: {
    minHeight: 56,
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  fieldText: { flex: 1 },
  scrim: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '90%',
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  content: { padding: 16, gap: 12 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrow: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', paddingVertical: 6 },
  dayCell: { flex: 1, alignItems: 'center', paddingVertical: 2 },
  day: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  options: { flexDirection: 'row', flexWrap: 'wrap' },
  optionCell: { width: '33.333%', padding: 4 },
  option: {
    minHeight: 52,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  disabled: { opacity: 0.35 },
  footer: { alignItems: 'flex-end' },
});
