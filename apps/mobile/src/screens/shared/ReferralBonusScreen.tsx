import React, { useState } from 'react';
import { ActivityIndicator, Linking, RefreshControl, ScrollView, Share, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import * as Clipboard from 'expo-clipboard';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ReferralBonusView } from '../../components/referrals/ReferralBonusView';
import { getEnv } from '../../config/auth0';
import { useTheme } from '../../contexts/ThemeContext';
import { useBonusDetail, useMinuteClock } from '../../hooks/useReferralBonus';
import { useStore } from '../../stores/RootStore';
import { trackReferralShared } from '../../utils/referralAnalytics';
import { bonusLocale, bonusPhoneRoute, bonusWhatsappUrl, formatBonusDate, type BonusReferral } from '../../utils/referralBonus';
import { forBusinessWebUrl } from '../../utils/storeWebUrl';

export default function ReferralBonusScreen() {
  const { campaignId } = useRoute<{ key: string; name: string; params: { campaignId: string } }>().params;
  const navigation = useNavigation<{ navigate: (name: string) => void }>();
  const { persona } = useStore();
  const { t, i18n } = useTranslation();
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const { detail, error, refreshing, refresh, retry } = useBonusDetail(campaignId);
  const now = useMinuteClock();
  const [copied, setCopied] = useState(false);

  if (!detail) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg, gap: spacing.md, backgroundColor: colors.pageBackground }}>
        {error ? (
          <>
            <Text style={{ color: colors.text.primary, textAlign: 'center' }}>
              {t(error === 'missing' ? 'referralBonus.unavailable' : 'referralBonus.loadError')}
            </Text>
            {error === 'failed' ? <Button mode="contained" onPress={() => void retry()}>{t('referralBonus.retry')}</Button> : null}
          </>
        ) : (
          <ActivityIndicator color={colors.primary.main} />
        )}
      </View>
    );
  }

  const c = detail.campaign;
  const code = detail.referralCode ?? '';
  const message = String(t(c.persona === 'business' ? 'referralBonus.shareMessageBiz' : 'referralBonus.shareMessage', {
    code,
    link: forBusinessWebUrl(getEnv().apiUrl),
  }));
  const onCopy = async () => {
    try {
      await Clipboard.setStringAsync(code);
      trackReferralShared(c.persona, 'copy', 'referral_bonus');
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };
  const onShare = async () => {
    try {
      const res = await Share.share({ message });
      if (res?.action === Share.sharedAction) trackReferralShared(c.persona, 'native_share', 'referral_bonus');
    } catch {
      await onCopy();
    }
  };
  const onWhatsapp = async () => {
    try {
      await Linking.openURL(bonusWhatsappUrl(message));
      trackReferralShared(c.persona, 'native_share', 'referral_bonus_whatsapp');
    } catch {
      await onShare();
    }
  };
  const onRemind = (r: BonusReferral) => {
    const text = String(t('referralBonus.reminderMessage', {
      business: r.businessName,
      deadline: formatBonusDate(c.endsAt, c.timezone, bonusLocale(i18n.language)),
    }));
    Linking.openURL(bonusWhatsappUrl(text, r.reminderPhone)).catch(() => undefined);
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.pageBackground }}
      contentContainerStyle={{ padding: spacing.md, paddingBottom: insets.bottom + 32, width: '100%', maxWidth: 640, alignSelf: 'center' }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}
    >
      <ReferralBonusView
        detail={detail}
        now={now}
        copied={copied}
        onCopy={() => void onCopy()}
        onShareWhatsapp={() => void onWhatsapp()}
        onShare={() => void onShare()}
        onRemind={onRemind}
        onEditPhone={() => navigation.navigate(bonusPhoneRoute(persona.activePersona === 'business' ? 'business' : 'agent'))}
        viewingAs={persona.activePersona === 'business' ? 'business' : 'agent'}
      />
    </ScrollView>
  );
}
