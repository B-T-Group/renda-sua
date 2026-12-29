import React, { useState } from 'react';
import { ActivityIndicator, Linking, RefreshControl, ScrollView, Share, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import * as Clipboard from 'expo-clipboard';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MyReferralsView } from '../../components/referrals/MyReferralsView';
import { getEnv } from '../../config/auth0';
import { useTheme } from '../../contexts/ThemeContext';
import { useMyReferrals } from '../../hooks/useMyReferrals';
import { useStore } from '../../stores/RootStore';
import { trackReferralShared } from '../../utils/referralAnalytics';
import { BONUS_ROUTE, bonusWhatsappUrl, type BonusPersona } from '../../utils/referralBonus';
import { forBusinessWebUrl } from '../../utils/storeWebUrl';

export default function MyReferralsScreen() {
  const navigation = useNavigation<{ navigate: (name: string, params: { campaignId: string }) => void }>();
  const { persona } = useStore();
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const s = useMyReferrals();
  const [copied, setCopied] = useState(false);

  if (!s.history) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg, gap: spacing.md, backgroundColor: colors.pageBackground }}>
        {s.failed ? (
          <>
            <Text style={{ color: colors.text.primary, textAlign: 'center' }}>{t('myReferrals.loadError')}</Text>
            <Button mode="contained" onPress={() => void s.retry()}>{t('referralBonus.retry')}</Button>
          </>
        ) : (
          <ActivityIndicator color={colors.primary.main} />
        )}
      </View>
    );
  }

  const shell: BonusPersona = persona.activePersona === 'business' ? 'business' : 'agent';
  const who = s.history.persona ?? shell;
  const code = s.history.referralCode ?? '';
  const message = String(t(shell === 'business' ? 'referralBonus.shareMessageBiz' : 'referralBonus.shareMessage', {
    code,
    link: forBusinessWebUrl(getEnv().apiUrl),
  }));
  const onCopy = async () => {
    try {
      await Clipboard.setStringAsync(code);
      trackReferralShared(who, 'copy', 'my_referrals');
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };
  const onShare = async () => {
    try {
      const res = await Share.share({ message });
      if (res?.action === Share.sharedAction) trackReferralShared(who, 'native_share', 'my_referrals');
    } catch {
      await onCopy();
    }
  };
  const onWhatsapp = async () => {
    try {
      await Linking.openURL(bonusWhatsappUrl(message));
      trackReferralShared(who, 'native_share', 'my_referrals_whatsapp');
    } catch {
      await onShare();
    }
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.pageBackground }}
      contentContainerStyle={{ padding: spacing.md, paddingBottom: insets.bottom + 32, width: '100%', maxWidth: 640, alignSelf: 'center', gap: spacing.md }}
      refreshControl={<RefreshControl refreshing={s.refreshing} onRefresh={() => void s.refresh()} />}
    >
      {s.failed ? <Text style={{ color: colors.error.main }}>{t('myReferrals.loadError')}</Text> : null}
      <MyReferralsView
        history={s.history}
        list={s.list}
        listFailed={s.listFailed}
        shell={shell}
        copied={copied}
        loadingMore={s.loadingMore}
        moreFailed={s.moreFailed}
        onCopy={() => void onCopy()}
        onShareWhatsapp={() => void onWhatsapp()}
        onShare={() => void onShare()}
        onOpenLive={(campaignId) => navigation.navigate(BONUS_ROUTE, { campaignId })}
        onLoadMore={() => void s.loadMore()}
        onRetry={() => void s.retry()}
      />
    </ScrollView>
  );
}
