import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Modal, Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import {
  getExpoCamera,
  type CameraPermissionState,
  type ScannedBarcode,
} from '../../utils/safeCamera';
import { parseStoreQrPayload } from '../../utils/storeQrScan';

const PRIMARY = '#0A4FB5';
const GOLD = '#F5B91E';

type Props = {
  visible: boolean;
  onClose: () => void;
  /** Called with the store id of a valid Rendasua store QR code. */
  onStoreScanned: (storeId: string) => void;
};

/**
 * Full-screen "Scan store QR" overlay. Loads expo-camera only through the
 * safeCamera guard, so it renders a graceful fallback on binaries without it.
 */
export function StoreQrScannerModal({ visible, onClose, onStoreScanned }: Props) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const camera = visible ? getExpoCamera() : null;
  const [permission, setPermission] = useState<CameraPermissionState | null>(null);
  const [invalid, setInvalid] = useState(false);
  // Lock after the first scan so navigation / the invalid banner fire only once.
  const lockedRef = useRef(false);

  useEffect(() => {
    if (!visible) return;
    lockedRef.current = false;
    setInvalid(false);
    setPermission(null);
    if (!camera) return;
    let cancelled = false;
    camera
      .getCameraPermissionsAsync()
      .then((p) => {
        if (!cancelled) setPermission(p);
      })
      .catch(() => {
        if (!cancelled) setPermission({ granted: false, canAskAgain: true, status: 'undetermined' });
      });
    return () => {
      cancelled = true;
    };
  }, [visible, camera]);

  const requestPermission = useCallback(async () => {
    if (!camera) return;
    try {
      setPermission(await camera.requestCameraPermissionsAsync());
    } catch {
      setPermission({ granted: false, canAskAgain: false, status: 'denied' });
    }
  }, [camera]);

  const onBarcodeScanned = useCallback(
    ({ data }: ScannedBarcode) => {
      if (lockedRef.current) return;
      lockedRef.current = true;
      const storeId = parseStoreQrPayload(data);
      if (!storeId) {
        setInvalid(true);
        return;
      }
      onClose();
      onStoreScanned(storeId);
    },
    [onClose, onStoreScanned]
  );

  const scanAgain = useCallback(() => {
    setInvalid(false);
    lockedRef.current = false;
  }, []);

  const granted = !!permission?.granted;
  const denied = !!permission && !permission.granted && !permission.canAskAgain;
  const CameraView = camera?.CameraView;
  const showCamera = !!CameraView && granted;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.root} testID="store-qr-scanner">
        {showCamera && CameraView ? (
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={invalid ? undefined : onBarcodeScanned}
          />
        ) : null}

        <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
          <Text style={styles.title}>
            {t('storeQrScanner.title', 'Scan store QR')}
          </Text>
          <Pressable
            onPress={onClose}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t('storeQrScanner.close', 'Close')}
            style={styles.closeIcon}
            testID="store-qr-scanner-close-icon"
          >
            <MaterialCommunityIcons name="close" size={26} color="#FFFFFF" />
          </Pressable>
        </View>

        <View style={styles.center} pointerEvents="box-none">
          {!camera ? (
            <View style={styles.card} testID="store-qr-scanner-unavailable">
              <MaterialCommunityIcons name="camera-off-outline" size={40} color={PRIMARY} />
              <Text style={styles.cardText}>
                {t(
                  'storeQrScanner.unavailable',
                  'QR scanning isn’t available in this version of the app. Update Rendasua from the app store to scan store QR codes.'
                )}
              </Text>
            </View>
          ) : !permission ? (
            <ActivityIndicator color="#FFFFFF" size="large" />
          ) : showCamera ? (
            <>
              <View style={styles.frame} testID="store-qr-scanner-frame">
                {(['tl', 'tr', 'bl', 'br'] as const).map((corner) => (
                  <View key={corner} style={[styles.corner, styles[corner]]} />
                ))}
              </View>
              {!invalid ? (
                <Text style={styles.instruction}>
                  {t(
                    'storeQrScanner.instruction',
                    'Point your camera at a Rendasua store QR code'
                  )}
                </Text>
              ) : null}
            </>
          ) : (
            <View style={styles.card} testID={denied ? 'store-qr-scanner-denied' : 'store-qr-scanner-permission'}>
              <MaterialCommunityIcons
                name={denied ? 'camera-lock-outline' : 'qrcode-scan'}
                size={40}
                color={PRIMARY}
              />
              <Text style={styles.cardTitle}>
                {denied
                  ? t('storeQrScanner.deniedTitle', 'Camera access is off')
                  : t('storeQrScanner.permissionTitle', 'Allow camera access')}
              </Text>
              <Text style={styles.cardText}>
                {denied
                  ? t(
                      'storeQrScanner.deniedBody',
                      'To scan store QR codes, allow camera access for Rendasua in your device settings.'
                    )
                  : t(
                      'storeQrScanner.permissionBody',
                      'Rendasua uses your camera only to scan store QR codes.'
                    )}
              </Text>
              {denied ? (
                <Pressable
                  onPress={() => {
                    void Linking.openSettings();
                  }}
                  accessibilityRole="button"
                  style={styles.primaryBtn}
                  testID="store-qr-scanner-open-settings"
                >
                  <Text style={styles.primaryBtnText}>
                    {t('storeQrScanner.openSettings', 'Open Settings')}
                  </Text>
                </Pressable>
              ) : (
                <Pressable
                  onPress={() => {
                    void requestPermission();
                  }}
                  accessibilityRole="button"
                  style={styles.primaryBtn}
                  testID="store-qr-scanner-allow"
                >
                  <Text style={styles.primaryBtnText}>
                    {t('storeQrScanner.allow', 'Allow camera')}
                  </Text>
                </Pressable>
              )}
            </View>
          )}
        </View>

        <View style={[styles.bottom, { paddingBottom: insets.bottom + 16 }]} pointerEvents="box-none">
          {invalid ? (
            <View style={styles.invalidBanner} testID="store-qr-scanner-invalid">
              <MaterialCommunityIcons name="qrcode-remove" size={24} color={GOLD} />
              <Text style={styles.invalidText}>
                {t('storeQrScanner.invalid', 'This isn’t a Rendasua store QR code')}
              </Text>
              <Pressable
                onPress={scanAgain}
                accessibilityRole="button"
                style={styles.scanAgainBtn}
                testID="store-qr-scanner-scan-again"
              >
                <Text style={styles.scanAgainText}>{t('storeQrScanner.scanAgain', 'Scan again')}</Text>
              </Pressable>
            </View>
          ) : null}
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            style={styles.closeBtn}
            testID="store-qr-scanner-close"
          >
            <Text style={styles.closeBtnText}>{t('storeQrScanner.close', 'Close')}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const CORNER = 36;
const STROKE = 4;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 8,
  },
  title: { color: '#FFFFFF', fontSize: 20, fontWeight: '600' },
  closeIcon: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  frame: { width: 250, height: 250 },
  corner: { position: 'absolute', width: CORNER, height: CORNER, borderColor: GOLD },
  tl: { top: 0, left: 0, borderTopWidth: STROKE, borderLeftWidth: STROKE, borderTopLeftRadius: 16 },
  tr: { top: 0, right: 0, borderTopWidth: STROKE, borderRightWidth: STROKE, borderTopRightRadius: 16 },
  bl: { bottom: 0, left: 0, borderBottomWidth: STROKE, borderLeftWidth: STROKE, borderBottomLeftRadius: 16 },
  br: { bottom: 0, right: 0, borderBottomWidth: STROKE, borderRightWidth: STROKE, borderBottomRightRadius: 16 },
  instruction: {
    color: '#FFFFFF',
    fontSize: 16,
    textAlign: 'center',
    marginTop: 28,
    paddingHorizontal: 12,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    gap: 12,
    maxWidth: 360,
    width: '100%',
  },
  cardTitle: { color: '#111827', fontSize: 18, fontWeight: '600', textAlign: 'center' },
  cardText: { color: '#374151', fontSize: 15, textAlign: 'center', lineHeight: 21 },
  primaryBtn: {
    backgroundColor: PRIMARY,
    borderRadius: 999,
    paddingVertical: 12,
    paddingHorizontal: 28,
    minHeight: 48,
    justifyContent: 'center',
    marginTop: 4,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
  bottom: { paddingHorizontal: 20, gap: 12 },
  invalidBanner: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    alignItems: 'center',
    gap: 10,
  },
  invalidText: { color: '#111827', fontSize: 16, fontWeight: '600', textAlign: 'center' },
  scanAgainBtn: {
    backgroundColor: PRIMARY,
    borderRadius: 999,
    paddingVertical: 10,
    paddingHorizontal: 24,
    minHeight: 44,
    justifyContent: 'center',
  },
  scanAgainText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
  closeBtn: {
    alignSelf: 'center',
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    paddingVertical: 10,
    paddingHorizontal: 32,
    minHeight: 44,
    justifyContent: 'center',
  },
  closeBtnText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
});
