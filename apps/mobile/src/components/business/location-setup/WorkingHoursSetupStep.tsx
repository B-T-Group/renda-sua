import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { HelperText, RadioButton, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../contexts/ThemeContext';
import { fontFamily } from '../../../theme/fonts';
import {
  editorRowsToOperatingHours,
  formatOperatingHoursSummary,
  isAllDaysClosed,
  operatingHoursToEditorRows,
  type OperatingHours,
} from '../../../utils/operatingHours';
import type { WorkingHoursSelectionMode } from '../../../utils/locationSetupHelpers';
import { OperatingHoursEditor } from '../OperatingHoursEditor';

export interface WorkingHoursSetupStepProps {
  mode: WorkingHoursSelectionMode;
  onChangeMode: (mode: WorkingHoursSelectionMode) => void;
  customHours: OperatingHours;
  onChangeCustomHours: (hours: OperatingHours) => void;
  isRestaurant: boolean;
  primaryLocationName?: string | null;
  primaryConfirmedHours?: OperatingHours | null;
  disabled?: boolean;
}

export function WorkingHoursSetupStep({
  mode,
  onChangeMode,
  customHours,
  onChangeCustomHours,
  isRestaurant,
  primaryLocationName,
  primaryConfirmedHours,
  disabled = false,
}: WorkingHoursSetupStepProps) {
  const { t } = useTranslation();
  const { colors, borderRadius, spacing } = useTheme();

  const editorRows = useMemo(
    () => operatingHoursToEditorRows(customHours),
    [customHours]
  );

  const primarySummary = useMemo(
    () =>
      primaryConfirmedHours
        ? formatOperatingHoursSummary(primaryConfirmedHours, (k, d) => t(k, d))
        : null,
    [primaryConfirmedHours, t]
  );

  const customAllClosed =
    isRestaurant && mode === 'custom' && isAllDaysClosed(customHours);

  const renderPresetCard = (opts: {
    id: WorkingHoursSelectionMode;
    testID: string;
    icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
    title: string;
    subtitle: string;
    isCustom?: boolean;
  }) => {
    const selected = mode === opts.id;
    return (
      <Pressable
        key={opts.id}
        onPress={() => onChangeMode(opts.id)}
        disabled={disabled}
        accessibilityRole="radio"
        accessibilityState={{ checked: selected, disabled }}
        testID={opts.testID}
        style={[
          styles.presetCard,
          {
            borderRadius: borderRadius.lg,
            backgroundColor: selected ? colors.primarySubtle : colors.background.paper,
            borderColor: selected ? colors.primary.main : colors.divider,
            borderWidth: selected ? 2 : 1,
            padding: spacing.md,
          },
        ]}
      >
        <View
          style={[
            styles.iconBox,
            {
              backgroundColor: selected
                ? colors.background.paper
                : colors.background.default,
              borderRadius: borderRadius.md,
            },
          ]}
        >
          <MaterialCommunityIcons
            name={opts.icon}
            size={20}
            color={selected ? colors.primary.main : colors.text.secondary}
          />
        </View>
        <View style={styles.flex}>
          <Text variant="titleSmall" style={[styles.bold, { color: colors.text.primary }]}>
            {opts.title}
          </Text>
          <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: 2 }}>
            {opts.subtitle}
          </Text>
        </View>
        {opts.isCustom ? (
          <MaterialCommunityIcons
            name={selected ? 'chevron-down' : 'chevron-right'}
            size={22}
            color={selected ? colors.primary.main : colors.text.secondary}
          />
        ) : (
          <View pointerEvents="none">
            <RadioButton.Android
              value={opts.id}
              status={selected ? 'checked' : 'unchecked'}
              color={colors.primary.main}
            />
          </View>
        )}
      </Pressable>
    );
  };

  return (
    <View style={styles.root}>
      {primaryConfirmedHours && primaryLocationName ? (
        <View
          style={[
            styles.prefillBanner,
            {
              backgroundColor: colors.primarySubtle,
              borderRadius: borderRadius.md,
              marginBottom: spacing.sm,
            },
          ]}
          testID="hours-primary-prefill-banner"
        >
          <MaterialCommunityIcons
            name="content-copy"
            size={16}
            color={colors.primary.main}
            style={styles.prefillIcon}
          />
          <View style={styles.flex}>
            <Text variant="labelMedium" style={[styles.bold, { color: colors.primary.main }]}>
              {t(
                'locationSetup.prefilledFromPrimary',
                'Prefilled from your primary location — change if needed'
              )}
            </Text>
            <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
              {primaryLocationName}
            </Text>
          </View>
        </View>
      ) : null}

      {primaryConfirmedHours && primarySummary ? (
        <>
          {renderPresetCard({
            id: 'primary',
            testID: 'setup-hours-primary',
            icon: 'store-clock-outline',
            title: t('locationSetup.hours.sameAsPrimary', 'Same as primary location'),
            subtitle: primarySummary,
          })}
          <Text
            variant="labelSmall"
            style={[
              styles.dividerLabel,
              { color: colors.text.secondary, marginVertical: spacing.xs },
            ]}
          >
            {t('locationSetup.hours.orChooseDifferent', 'or choose different hours')}
          </Text>
        </>
      ) : null}

      <View style={styles.stack}>
        {renderPresetCard({
          id: 'mon_sat',
          testID: 'setup-hours-mon-sat',
          icon: 'calendar-week',
          title: t('locationSetup.hours.monSatTitle', 'Mon–Sat · 8:00–19:00'),
          subtitle: t('locationSetup.hours.monSatSubtitle', 'Closed on Sunday'),
        })}

        {renderPresetCard({
          id: 'every_day',
          testID: 'setup-hours-every-day',
          icon: 'clock-outline',
          title: t('locationSetup.hours.everyDayTitle', 'Every day · 9:00–21:00'),
          subtitle: t('locationSetup.hours.everyDaySubtitle', 'Open seven days a week'),
        })}

        {renderPresetCard({
          id: 'custom',
          testID: 'setup-hours-custom',
          icon: 'tune-variant',
          title: t('locationSetup.hours.customTitle', 'Customize hours'),
          subtitle: t('locationSetup.hours.customSubtitle', 'Set hours for each day'),
          isCustom: true,
        })}
      </View>

      {mode === 'custom' ? (
        <View style={[styles.editorWrap, { marginTop: spacing.sm }]}>
          <OperatingHoursEditor
            value={editorRows}
            onChange={(rows) => onChangeCustomHours(editorRowsToOperatingHours(rows))}
            disabled={disabled}
            offDayLabel={t('common.closed', 'Closed')}
          />
          {customAllClosed ? (
            <HelperText type="error" visible>
              {t(
                'locationSetup.hours.restaurantNeedsOpenDay',
                'Restaurants must have at least one open day.'
              )}
            </HelperText>
          ) : null}
        </View>
      ) : null}

      <View style={[styles.infoRow, { marginTop: spacing.md }]}>
        <MaterialCommunityIcons
          name="information-outline"
          size={16}
          color={colors.text.secondary}
          style={styles.infoIcon}
        />
        <Text
          variant="bodySmall"
          style={[styles.flex, { color: colors.text.secondary, lineHeight: 18 }]}
        >
          {t(
            'locationSetup.hours.localTimesNote',
            'These are local times at your location.'
          )}
        </Text>
      </View>

      {isRestaurant ? (
        <Text
          variant="bodySmall"
          style={[
            styles.restaurantNote,
            { color: colors.text.secondary, marginTop: spacing.xs },
          ]}
          testID="setup-hours-restaurant-note"
        >
          {t(
            'locationSetup.hours.restaurantConfirmNote',
            'Restaurants must confirm their hours before taking orders.'
          )}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { width: '100%' },
  flex: { flex: 1 },
  bold: { fontFamily: fontFamily.bold },
  prefillBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 10,
  },
  prefillIcon: { marginTop: 2 },
  dividerLabel: { textAlign: 'center' },
  stack: { gap: 10 },
  presetCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconBox: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editorWrap: { width: '100%' },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  infoIcon: { marginTop: 2 },
  restaurantNote: { textAlign: 'center', lineHeight: 18 },
});
