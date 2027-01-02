import React, { useEffect, useState } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Button } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../../contexts/ThemeContext';
import { businessVerificationApi } from '../../services/businessVerificationApi';
import { getProfileMeCache } from '../../utils/dashboardDataCache';
import type { BusinessRootStackParamList } from '../../navigation/types';
import { AgreementHtmlEmbed } from './AgreementHtmlEmbed';

/** Cameroon merchant agreement in the business Terms view; hidden elsewhere. */
export function CameroonAgreementTerms() {
  const navigation =
    useNavigation<NativeStackNavigationProp<BusinessRootStackParamList>>();
  const routes: string[] = navigation.getState?.()?.routeNames ?? [];
  const cached = getProfileMeCache()?.value.me;
  if (
    !routes.includes('BusinessMerchantAgreement') ||
    (cached && !cached.business)
  ) {
    return null;
  }
  return <BusinessCameroonAgreementTerms />;
}

function BusinessCameroonAgreementTerms() {
  const { t } = useTranslation();
  const { colors, typography } = useTheme();
  const navigation =
    useNavigation<NativeStackNavigationProp<BusinessRootStackParamList>>();
  const [html, setHtml] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let active = true;
    businessVerificationApi
      .getMerchantAgreement()
      .then((res) => {
        if (active && res.success && res.data?.version === '2027-01-1-cm') {
          setHtml(res.data.html);
        }
      })
      .catch(() => {
        // The general Terms remain available if the merchant agreement cannot load.
      });
    return () => {
      active = false;
    };
  }, []);

  if (!html) return null;

  return (
    <View style={styles.section}>
      <Text
        style={[
          styles.title,
          { color: colors.primary.main },
          typography.subtitle1 as import('react-native').TextStyle,
        ]}
      >
        {t(
          'business.contract.cmTermsTitle',
          'Merchant partnership agreement — Cameroon'
        )}
      </Text>
      <Text style={[styles.body, { color: colors.text.primary }]}>
        {t(
          'business.contract.cmTermsBody',
          'Your partnership with Rendasua is governed by the merchant partnership agreement for Cameroon.'
        )}
      </Text>
      <Button mode="outlined" onPress={() => setOpen(true)}>
        {t('business.contract.cmTermsView', 'Read the Cameroon agreement')}
      </Button>
      <Button
        mode="text"
        onPress={() => navigation.navigate('BusinessMerchantAgreement')}
      >
        {t('business.contract.cmTermsOpen', 'Open my merchant agreement')}
      </Button>
      <Modal
        visible={open}
        animationType="slide"
        onRequestClose={() => setOpen(false)}
      >
        <SafeAreaView
          style={[styles.modal, { backgroundColor: colors.pageBackground }]}
        >
          <AgreementHtmlEmbed html={html} style={styles.embed} />
          <Button mode="contained" onPress={() => setOpen(false)}>
            {t('common.close', 'Close')}
          </Button>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginBottom: 20 },
  title: { marginBottom: 8, fontWeight: '600' },
  body: { marginBottom: 12 },
  modal: { flex: 1, padding: 16 },
  embed: { flex: 1, marginBottom: 12 },
});
