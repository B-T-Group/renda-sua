import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import {
  ActivityIndicator,
  Button,
  IconButton,
  Text,
} from 'react-native-paper';
import { StatusPill } from '../common/StatusPill';
import { useTheme } from '../../contexts/ThemeContext';
import type { DocumentStatus } from '../../utils/documentLibrary';

export type DocumentIconName = keyof typeof MaterialCommunityIcons.glyphMap;

export function documentIcon(
  type: string,
  contentType?: string
): DocumentIconName {
  switch (type) {
    case 'id_card':
    case 'identity':
      return 'card-account-details-outline';
    case 'passport':
      return 'passport';
    case 'driver_license':
    case 'vehicle_registration':
      return 'car';
    case 'proof_of_address':
    case 'utility_bill':
      return 'home-outline';
    case 'company_registration':
    case 'certificate_of_incorporation':
    case 'memorandum_of_association':
    case 'business_license':
    case 'trade_license':
    case 'import_export_license':
      return 'domain';
    case 'insurance_certificate':
      return 'shield-check-outline';
    case 'rendasua_contract_agreement':
    case 'rental_agreement':
      return 'file-sign';
    case 'rendasua_training_completion':
      return 'certificate-outline';
    case 'order_receipt':
    case 'export_bc':
    case 'export_proforma':
    case 'export_invoice':
    case 'export_receipt':
    case 'export_credit_note':
      return 'receipt-text';
    case 'tax_clearance':
    case 'bank_statements':
    case 'bank_reference':
    case 'pay_slip':
    case 'employment_letter':
      return 'bank-outline';
    default:
      if (contentType?.startsWith('image/')) return 'image-outline';
      if (contentType === 'application/pdf') return 'file-pdf-box';
      return 'file-document-outline';
  }
}

type Props = {
  id: string;
  title: string;
  meta?: string;
  detail?: string | null;
  detailTone?: 'error' | 'normal';
  icon: DocumentIconName;
  status: DocumentStatus;
  primaryLabel?: string;
  primaryEmphasized?: boolean;
  onPrimary?: () => void;
  onMore?: () => void;
  busy?: boolean;
  disabled?: boolean;
  divider?: boolean;
};

export function DocumentLibraryRow({
  id,
  title,
  meta,
  detail,
  detailTone = 'normal',
  icon,
  status,
  primaryLabel,
  primaryEmphasized,
  onPrimary,
  onMore,
  busy,
  disabled,
  divider,
}: Props) {
  const { t } = useTranslation();
  const { colors, typography } = useTheme();

  const tone =
    status === 'approved' || status === 'signed'
      ? {
          bg: colors.successTint,
          fg: colors.success.dark,
          icon: 'check-circle-outline' as const,
        }
      : status === 'rejected' || status === 'expired'
      ? {
          bg: colors.errorTint,
          fg: colors.error.dark,
          icon: 'close-circle-outline' as const,
        }
      : status === 'available'
      ? {
          bg: colors.primarySubtle,
          fg: colors.primary.dark,
          icon: 'file-document-outline' as const,
        }
      : {
          bg: colors.warningTint,
          fg: colors.warning.dark,
          icon: 'clock-outline' as const,
        };

  return (
    <View
      testID={'document-row-' + id}
      style={[
        styles.row,
        divider
          ? {
              borderTopWidth: StyleSheet.hairlineWidth,
              borderTopColor: colors.divider,
            }
          : null,
      ]}
    >
      <View style={styles.top}>
        <View style={[styles.icon, { backgroundColor: colors.primaryTint }]}>
          <MaterialCommunityIcons
            name={icon}
            size={22}
            color={colors.primary.main}
          />
        </View>
        <View style={styles.info}>
          <Text
            style={[
              typography.body2,
              styles.title,
              { color: colors.text.primary },
            ]}
          >
            {title}
          </Text>
          {meta ? (
            <Text
              variant="bodySmall"
              style={{ color: colors.text.secondary }}
              numberOfLines={2}
            >
              {meta}
            </Text>
          ) : null}
          {detail ? (
            <Text
              variant="bodySmall"
              style={[
                styles.detail,
                {
                  color:
                    detailTone === 'error'
                      ? colors.error.dark
                      : colors.text.secondary,
                },
              ]}
            >
              {detail}
            </Text>
          ) : null}
        </View>
      </View>
      <View style={styles.actions}>
        <StatusPill
          compact
          label={t('documentLibrary.status.' + status)}
          backgroundColor={tone.bg}
          textColor={tone.fg}
          icon={tone.icon}
        />
        <View style={styles.spacer} />
        {onPrimary && primaryLabel ? (
          busy ? (
            <ActivityIndicator
              size={20}
              color={colors.primary.main}
              style={styles.loading}
            />
          ) : (
            <Button
              compact
              mode={primaryEmphasized ? 'contained' : 'text'}
              onPress={onPrimary}
              disabled={disabled}
              accessibilityLabel={t('documentLibrary.actionFor', {
                action: primaryLabel,
                name: title,
              })}
              testID={'document-primary-' + id}
              style={styles.primary}
            >
              {primaryLabel}
            </Button>
          )
        ) : null}
        {onMore ? (
          <IconButton
            icon="dots-horizontal"
            size={22}
            iconColor={colors.text.secondary}
            onPress={onMore}
            disabled={disabled}
            accessibilityLabel={t('documentLibrary.more', { name: title })}
            testID={'document-more-' + id}
            style={styles.more}
          />
        ) : null}
      </View>
    </View>
  );
}

export function DocumentSheetAction({
  icon,
  label,
  description,
  onPress,
  destructive,
  disabled,
  testID,
}: {
  icon: DocumentIconName;
  label: string;
  description?: string;
  onPress: () => void;
  destructive?: boolean;
  disabled?: boolean;
  testID?: string;
}) {
  const { colors, typography } = useTheme();
  const color = destructive ? colors.error.dark : colors.text.primary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.sheetAction,
        { backgroundColor: pressed ? colors.surfaceInput : 'transparent' },
        disabled ? { opacity: 0.5 } : null,
      ]}
    >
      <MaterialCommunityIcons
        name={icon}
        size={22}
        color={destructive ? colors.error.dark : colors.primary.main}
      />
      <View style={styles.info}>
        <Text style={[typography.body2, { color }]}>{label}</Text>
        {description ? (
          <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
            {description}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 8 },
  top: { flexDirection: 'row', alignItems: 'flex-start' },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  info: { flex: 1, minWidth: 0 },
  title: { fontWeight: '600', marginBottom: 2 },
  detail: { marginTop: 4 },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    marginTop: 6,
    paddingLeft: 52,
    minHeight: 44,
  },
  spacer: { flex: 1, minWidth: 8 },
  primary: { marginVertical: 2 },
  more: { margin: 0, marginLeft: 4 },
  loading: { marginHorizontal: 16 },
  sheetAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 52,
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderRadius: 8,
  },
});
