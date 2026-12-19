import React, { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Modal, Portal, Text } from 'react-native-paper';
import { WebView } from 'react-native-webview';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../../contexts/ThemeContext';
import { fontFamily } from '../../../theme/fonts';
import { isAllowedMetaPreviewNavigation } from '../../../utils/metaAdPreview';

/**
 * Full-screen in-app viewer for Meta's signed ad preview (react-native-webview, already in the native build).
 * Navigation is limited to Meta hosts so tapping the ad cannot take the modal elsewhere.
 */
export function BoostMetaAdPreviewModal({
  visible,
  url,
  onClose,
}: {
  visible: boolean;
  url: string | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const openInBrowser = () => {
    if (url) void Linking.openURL(url).catch(() => undefined);
  };

  return (
    <Portal>
      <Modal
        visible={visible && !!url}
        onDismiss={onClose}
        contentContainerStyle={[
          styles.fullscreen,
          { width: windowWidth, height: windowHeight, backgroundColor: colors.surface },
        ]}
        style={styles.modal}
      >
      <View testID="boost-meta-preview-modal" style={[styles.root, { backgroundColor: colors.surface, paddingTop: insets.top }]}>
        <View style={[styles.header, { borderBottomColor: colors.divider }]}>
          <Text accessibilityRole="header" numberOfLines={1} style={[styles.title, { color: colors.text.primary }]}>
            {t('business.boosts.ad.livePreviewTitle', 'Live ad on Meta')}
          </Text>
          <Pressable
            testID="boost-meta-preview-close"
            accessibilityRole="button"
            accessibilityLabel={t('common.close', 'Close')}
            hitSlop={12}
            onPress={onClose}
            style={styles.close}
          >
            <MaterialCommunityIcons name="close" size={24} color={colors.text.primary} />
          </Pressable>
        </View>
        <View style={styles.body}>
          {url && !failed ? (
            <WebView
              testID="boost-meta-preview-webview"
              source={{ uri: url }}
              originWhitelist={['https://*']}
              onShouldStartLoadWithRequest={(req) => isAllowedMetaPreviewNavigation(req.url)}
              setSupportMultipleWindows={false}
              javaScriptEnabled
              domStorageEnabled
              onLoadEnd={() => setLoading(false)}
              onError={() => {
                setLoading(false);
                setFailed(true);
              }}
              style={styles.webview}
            />
          ) : null}
          {loading && !failed ? (
            <View testID="boost-meta-preview-loading" style={styles.overlay} pointerEvents="none">
              <ActivityIndicator size="large" color={colors.primary.main} />
            </View>
          ) : null}
          {failed ? (
            <View testID="boost-meta-preview-failed" style={styles.overlay}>
              <Text style={[styles.failedText, { color: colors.text.secondary }]}>
                {t('business.boosts.ad.metaUnavailable', 'Live preview isn’t available right now — see the preview above.')}
              </Text>
            </View>
          ) : null}
        </View>
        <View style={[styles.footer, { borderTopColor: colors.divider, paddingBottom: Math.max(insets.bottom, 12) }]}>
          <Pressable testID="boost-meta-preview-browser" accessibilityRole="link" onPress={openInBrowser} hitSlop={8} style={styles.browserLink}>
            <MaterialCommunityIcons name="open-in-new" size={18} color={colors.primary.main} />
            <Text style={[styles.browserText, { color: colors.primary.main }]}>
              {t('business.boosts.ad.openInBrowser', 'Open in browser')}
            </Text>
          </Pressable>
        </View>
      </View>
      </Modal>
    </Portal>
  );
}

const styles = StyleSheet.create({
  modal: { margin: 0 },
  fullscreen: { flex: 1, margin: 0, alignSelf: 'stretch' },
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { flex: 1, fontSize: 17, fontFamily: fontFamily.semibold },
  close: { padding: 4, marginLeft: 12 },
  body: { flex: 1 },
  webview: { flex: 1, backgroundColor: 'transparent' },
  overlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', padding: 24 },
  failedText: { textAlign: 'center', fontSize: 14 },
  footer: { alignItems: 'center', paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth },
  browserLink: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6 },
  browserText: { fontSize: 14, fontFamily: fontFamily.semibold },
});
