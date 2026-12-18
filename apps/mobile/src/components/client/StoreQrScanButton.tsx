import { useCallback, useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/contexts/ThemeContext';
import { isCameraAvailable } from '../../utils/safeCamera';
import { StoreQrScannerModal } from './StoreQrScannerModal';

/**
 * Header button (right of the country selector on the client home page) that
 * opens the store QR scanner. Hidden when the camera native module is missing
 * (older 1.1.1 binaries on OTA, web), so nobody sees a dead button.
 */
export function StoreQrScanButton() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation<{
    navigate: (name: string, params?: object) => void;
    getParent: () => { navigate: (name: string, params?: object) => void } | undefined;
  }>();
  const [open, setOpen] = useState(false);

  const close = useCallback(() => setOpen(false), []);

  // Same destination as store deep links and store cards: the StoreDetail screen.
  const onStoreScanned = useCallback(
    (storeId: string) => {
      const target = navigation.getParent() ?? navigation;
      target.navigate('StoreDetail', { businessId: storeId });
    },
    [navigation]
  );

  if (!isCameraAvailable()) return null;

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={t('storeQrScanner.open', 'Scan a store QR code')}
        style={styles.btn}
        testID="home-store-qr-scan-button"
      >
        <MaterialCommunityIcons name="qrcode-scan" size={24} color={colors.primary.main} />
      </Pressable>
      <StoreQrScannerModal visible={open} onClose={close} onStoreScanned={onStoreScanned} />
    </>
  );
}

const styles = StyleSheet.create({
  btn: {
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 40,
    minHeight: 44,
  },
});
