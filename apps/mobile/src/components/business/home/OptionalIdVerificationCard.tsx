import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../contexts/ThemeContext';
import type { BusinessVerificationStatus } from '../../../services/businessVerificationApi';
import { isOptionalIdVerificationDue } from '../../../utils/businessDashboardSetup';

export interface OptionalIdVerificationCardProps {
  status: BusinessVerificationStatus | null | undefined;
  onUploadId: () => void;
  now?: Date;
}

const DISMISS_STORAGE_KEY = 'rendasua_optional_id_card_dismissed';

export function OptionalIdVerificationCard({
  status,
  onUploadId,
  now,
}: OptionalIdVerificationCardProps) {
  const { t } = useTranslation();
  const { colors, borderRadius, spacing } = useTheme();
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    AsyncStorage.getItem(DISMISS_STORAGE_KEY)
      .then((val) => {
        if (!cancelled && val === '1') setDismissed(true);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  if (dismissed || !isOptionalIdVerificationDue(status, now)) {
    return null;
  }

  const handleDismiss = () => {
    setDismissed(true);
    void AsyncStorage.setItem(DISMISS_STORAGE_KEY, '1').catch(() => undefined);
  };

  return (
    <View
      testID="optional-id-verification-card"
      style={[
        styles.card,
        {
          borderRadius: borderRadius.lg,
          padding: spacing.md,
          marginBottom: spacing.md,
        },
      ]}
    >
      <View style={styles.row}>
        <View style={styles.iconBox}>
          <MaterialCommunityIcons
            name="card-account-details-outline"
            size={20}
            color={colors.primary.main}
          />
        </View>
        <View style={styles.contentCol}>
          <View style={styles.titleRow}>
            <Text style={[styles.title, { color: colors.text.primary }]}>
              {t('business.optionalId.title', 'Verify your ID')}
            </Text>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>
                {t('business.optionalId.badge', 'Optional')}
              </Text>
            </View>
          </View>
          <Text style={[styles.desc, { color: colors.text.secondary }]}>
            {t(
              'business.optionalId.description',
              'Upload your ID card to earn the Verified badge on your store.'
            )}
          </Text>
          <View style={styles.trustPill}>
            <MaterialCommunityIcons
              name="check-decagram-outline"
              size={15}
              color="#0B6B46"
            />
            <Text style={styles.trustText}>
              {t(
                'business.optionalId.trustHint',
                'Verified stores get more customer trust.'
              )}
            </Text>
          </View>
          <View style={styles.actionsRow}>
            <TouchableOpacity
              testID="optional-id-upload-cta"
              accessibilityRole="button"
              onPress={onUploadId}
              style={[
                styles.uploadBtn,
                { backgroundColor: colors.primary.main },
              ]}
            >
              <Text
                style={[styles.uploadBtnText, { color: colors.primary.contrast }]}
              >
                {t('business.optionalId.cta', 'Upload ID')}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="optional-id-later-cta"
              accessibilityRole="button"
              onPress={handleDismiss}
              style={styles.laterBtn}
            >
              <Text
                style={[styles.laterBtnText, { color: colors.text.secondary }]}
              >
                {t('business.optionalId.later', 'Later')}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1.5,
    borderColor: '#F2D08A',
    backgroundColor: '#FFFDF7',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#EEF4FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  contentCol: {
    flex: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    flexShrink: 1,
  },
  badge: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#92400E',
  },
  desc: {
    fontSize: 13,
    lineHeight: 18,
    marginTop: 4,
  },
  trustPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#E6F9F0',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginTop: 10,
    marginBottom: 12,
  },
  trustText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0B6B46',
    flexShrink: 1,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  uploadBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  uploadBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  laterBtn: {
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  laterBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
