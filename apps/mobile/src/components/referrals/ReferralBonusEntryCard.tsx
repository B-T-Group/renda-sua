import React, { useState } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import * as Clipboard from 'expo-clipboard';
import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../../contexts/ThemeContext';
import { useActiveBonus } from '../../hooks/useReferralBonus';
import { useStore } from '../../stores/RootStore';
import { fontFamily } from '../../theme/fonts';
import { trackReferralShared } from '../../utils/referralAnalytics';
import { BONUS_ROUTE, bonusLocale, formatBonusAmount, formatBonusDate, type ActiveBonus } from '../../utils/referralBonus';

export function ReferralBonusEntry({ bonus, onOpen, style }: { bonus: ActiveBonus; onOpen: () => void; style?: StyleProp<ViewStyle> }) {
  const { t, i18n } = useTranslation();
  const { colors, borderRadius } = useTheme();
  const [copied, setCopied] = useState(false);
  const locale = bonusLocale(i18n.language);
  const vars = {
    amount: formatBonusAmount(bonus.amount, bonus.currency, locale),
    deadline: formatBonusDate(bonus.endsAt, bonus.timezone, locale),
  };
  const copy = async () => {
    try {
      await Clipboard.setStringAsync(bonus.referralCode);
      trackReferralShared(bonus.persona, 'copy', 'referral_bonus_entry');
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };
  return (
    <View testID="bonus-entry" style={[styles.card, { backgroundColor: colors.accent.tint, borderColor: colors.accent.main, borderRadius: borderRadius.lg }, style]}>
      <View style={styles.row}>
        <MaterialCommunityIcons name="gift-outline" size={22} color={colors.accent.text} />
        <Text style={[styles.title, { color: colors.accent.text }]}>{t('referralBonus.homeTitle', vars)}</Text>
      </View>
      <Text variant="bodyMedium" style={{ color: colors.text.primary }}>
        {t(bonus.persona === 'business' ? 'referralBonus.homeBodyBiz' : 'referralBonus.homeBody', vars)}
      </Text>
      <View style={[styles.row, { flexWrap: 'wrap' }]}>
        <Pressable
          testID="bonus-entry-open"
          accessibilityRole="button"
          onPress={onOpen}
          style={[styles.btn, { backgroundColor: colors.primary.main, borderRadius: borderRadius.button }]}
        >
          <Text style={[styles.btnText, { color: colors.primary.contrast }]}>{t('referralBonus.homeCta')}</Text>
        </Pressable>
        <Pressable
          testID="bonus-entry-copy"
          accessibilityRole="button"
          accessibilityLabel={t('referralBonus.yourCode') + ' ' + bonus.referralCode + ', ' + t('referralBonus.copy')}
          onPress={() => void copy()}
          style={[styles.btn, styles.row, { backgroundColor: colors.surface, borderRadius: borderRadius.button }]}
        >
          <Text style={[styles.btnText, { color: colors.text.primary }]}>{copied ? t('referralBonus.copied') : bonus.referralCode}</Text>
          <MaterialCommunityIcons name={copied ? 'check' : 'content-copy'} size={16} color={colors.primary.main} />
        </Pressable>
      </View>
    </View>
  );
}

/** Shown only while a referral bonus campaign is live for this user. */
export const ReferralBonusEntryCard = observer(function ReferralBonusEntryCard({ style }: { style?: StyleProp<ViewStyle> }) {
  const { auth } = useStore();
  const navigation = useNavigation<{ navigate: (name: string, params: { campaignId: string }) => void }>();
  const bonus = useActiveBonus(auth.isAuthenticated ? auth.user?.id : null);
  if (!bonus) return null;
  return <ReferralBonusEntry bonus={bonus} style={style} onOpen={() => navigation.navigate(BONUS_ROUTE, { campaignId: bonus.id })} />;
});

const styles = StyleSheet.create({
  card: { borderWidth: 1.5, padding: 16, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontFamily: fontFamily.display, fontSize: 17, lineHeight: 23, flexShrink: 1 },
  btn: { minHeight: 44, paddingHorizontal: 16, justifyContent: 'center' },
  btnText: { fontFamily: fontFamily.semibold, fontSize: 14, lineHeight: 20 },
});
