import React, { useCallback } from 'react';
import { Pressable, Share, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../contexts/ThemeContext';
import { trackReferralShared } from '../../../utils/referralAnalytics';
import { SkeletonBone } from '../../common/SkeletonBone';

/** Blue card with the agent's referral code and a Share button. */
export function AgentReferralCodeHero({
  code,
  compact = false,
}: {
  code: string | null;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const { colors, borderRadius, spacing, swiftRadius } = useTheme();

  const share = useCallback(async () => {
    if (!code) return;
    try {
      const result = await Share.share({
        message: t('referrals.shareText', {
          defaultValue: 'Join Rendasua with my referral code {{code}}!',
          code,
        }),
      });
      if (result?.action === Share.sharedAction) {
        trackReferralShared('agent', 'native_share', 'agent_home');
      }
    } catch {
      // Share sheet dismissed or unavailable.
    }
  }, [code, t]);

  return (
    <View
      testID="home-referral-code"
      style={{
        backgroundColor: colors.primary.main,
        ...swiftRadius.card,
        padding: compact ? spacing.sm + 2 : spacing.md,
        paddingHorizontal: spacing.md,
        marginBottom: spacing.sm,
      }}
    >
      <Text
        variant="labelMedium"
        style={{ color: colors.primary.contrast, opacity: 0.85 }}
      >
        {t('agent.earnHome.prospect.codeTitle', 'Your referral code')}
      </Text>
      <View style={styles.row}>
        {code ? (
          <Text
            selectable
            style={{
              color: colors.primary.contrast,
              fontSize: compact ? 28 : 34,
              fontWeight: '700',
              letterSpacing: 5,
              flex: 1,
            }}
          >
            {code}
          </Text>
        ) : (
          <View style={{ flex: 1 }}>
            <SkeletonBone height={32} width={150} />
          </View>
        )}
        <Pressable
          testID="home-referral-share"
          accessibilityRole="button"
          disabled={!code}
          onPress={() => void share()}
          style={({ pressed }) => [
            styles.share,
            {
              backgroundColor: colors.surface,
              borderRadius: borderRadius.button,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
        >
          <MaterialCommunityIcons
            name="share-variant"
            size={18}
            color={colors.primary.main}
          />
          <Text
            variant="labelLarge"
            style={{ color: colors.primary.main, fontWeight: '700' }}
          >
            {t('agent.earnHome.prospect.share', 'Share')}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', marginTop: 6, gap: 12 },
  share: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
});
