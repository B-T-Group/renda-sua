import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Image, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { ActivityIndicator, Button, Text } from 'react-native-paper';
import { useTheme } from '../../../contexts/ThemeContext';
import { fontFamily } from '../../../theme/fonts';
import {
  AddItemExtraDetailsForm,
  type ExtraDetailsInput,
} from './AddItemExtraDetailsForm';
import type { ProcessingStageState as ProcessingStage } from '../../../utils/productCreateProcessing';

export type { ExtraDetailsInput } from './AddItemExtraDetailsForm';

export interface AddItemBuildingStepProps {
  photoUri?: string | null;
  stages: ProcessingStage[];
  failed: boolean;
  timedOut: boolean;
  error?: string | null;
  onRetry: () => void;
  onBackToPhotos: () => void;
  /** True when the AI could not autofill from the photo alone and needs extra details. */
  needsExtraDetails?: boolean;
  /** True while retrying AI autofill with the extra details the merchant entered. */
  retryingWithDetails?: boolean;
  /** Initial name (if any) to prefill in the extra-details prompt. */
  initialName?: string;
  /** Initial extra details to prefill in the extra-details prompt. */
  initialDetails?: string;
  onRetryWithDetails?: (input: ExtraDetailsInput) => void;
  onContinueManually?: (input: ExtraDetailsInput) => void;
  /** Captures only: freeze the scan line. */
  disableAnimation?: boolean;
}

type LineState = 'pending' | 'active' | 'done' | 'error';

/** Merge the pipeline stages into the three lines a merchant understands. */
function lineStates(stages: ProcessingStage[]): LineState[] {
  const s = (k: string) => stages.find((x) => x.key === k)?.status ?? 'pending';
  const merge = (...keys: string[]): LineState => {
    const all = keys.map(s).filter((v) => v !== 'skipped');
    if (all.some((v) => v === 'error')) return 'error';
    if (all.length && all.every((v) => v === 'done')) return 'done';
    if (all.some((v) => v === 'active' || v === 'done')) return 'active';
    return 'pending';
  };
  return [merge('upload'), merge('draft'), merge('cleanup', 'analyze')];
}

/** Short, honest wait screen. Prompts for extra details when AI cannot autofill from the photo alone. */
export function AddItemBuildingStep({
  photoUri,
  stages,
  failed,
  timedOut,
  error: _error,
  onRetry,
  onBackToPhotos,
  needsExtraDetails = false,
  retryingWithDetails = false,
  initialName = '',
  initialDetails = '',
  onRetryWithDetails,
  onContinueManually,
  disableAnimation,
}: AddItemBuildingStepProps) {
  const { t } = useTranslation();
  const { colors, spacing, swiftRadius } = useTheme();
  const scan = useRef(new Animated.Value(0.35)).current;
  const showPrompt = needsExtraDetails && !failed;

  useEffect(() => {
    if (disableAnimation || failed || (showPrompt && !retryingWithDetails)) {
      return undefined;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(scan, {
          toValue: 1,
          duration: 1100,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(scan, {
          toValue: 0,
          duration: 1100,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [disableAnimation, failed, retryingWithDetails, scan, showPrompt]);

  if (showPrompt) {
    return (
      <AddItemExtraDetailsForm
        photoUri={photoUri}
        initialName={initialName}
        initialDetails={initialDetails}
        retryingWithDetails={retryingWithDetails}
        onRetryWithDetails={onRetryWithDetails}
        onContinueManually={onContinueManually}
      />
    );
  }

  const states = lineStates(stages);
  const labels = [
    t('business.addItem.building.upload', 'Uploading your photo'),
    t('business.addItem.building.draft', 'Creating your listing'),
    t('business.addItem.building.analyze', 'Reading the photo with AI'),
  ];
  const SIZE = 200;

  return (
    <View style={[styles.root, { padding: spacing.lg }]}>
      <View
        style={[
          styles.photo,
          { width: SIZE, height: SIZE, backgroundColor: colors.primaryTint },
        ]}
      >
        {photoUri ? (
          <Image source={{ uri: photoUri }} style={StyleSheet.absoluteFill} />
        ) : null}
        {!failed ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.scan,
              {
                backgroundColor: colors.accent.main,
                transform: [
                  {
                    translateY: scan.interpolate({
                      inputRange: [0, 1],
                      outputRange: [8, SIZE - 12],
                    }),
                  },
                ],
              },
            ]}
          />
        ) : null}
      </View>

      <Text
        variant="headlineSmall"
        style={{
          color: colors.text.primary,
          fontFamily: fontFamily.displayBold,
          textAlign: 'center',
          marginTop: spacing.lg,
        }}
      >
        {failed
          ? t(
              'business.addItem.building.failedTitle',
              'Could not prepare your listing'
            )
          : t('business.addItem.building.title', 'Getting your listing ready')}
      </Text>

      <View
        style={{
          width: '100%',
          maxWidth: 320,
          marginTop: spacing.lg,
          gap: spacing.sm,
        }}
      >
        {labels.map((label, i) => {
          const st = states[i];
          return (
            <View key={label} style={styles.line}>
              <View style={styles.lineIcon}>
                {st === 'done' ? (
                  <MaterialCommunityIcons
                    name="check-circle"
                    size={20}
                    color={colors.success.main}
                  />
                ) : st === 'active' ? (
                  <ActivityIndicator size={16} color={colors.primary.main} />
                ) : st === 'error' ? (
                  <MaterialCommunityIcons
                    name="alert-circle"
                    size={20}
                    color={colors.error.main}
                  />
                ) : (
                  <MaterialCommunityIcons
                    name="circle-outline"
                    size={18}
                    color={colors.text.disabled}
                  />
                )}
              </View>
              <Text
                variant="bodyMedium"
                style={{
                  color:
                    st === 'pending'
                      ? colors.text.disabled
                      : st === 'error'
                      ? colors.error.main
                      : colors.text.primary,
                  flex: 1,
                }}
              >
                {label}
              </Text>
            </View>
          );
        })}
      </View>

      {failed ? (
        <View style={{ width: '100%', maxWidth: 320, marginTop: spacing.lg }}>
          <Text
            testID="add-item-building-friendly-error"
            variant="bodyMedium"
            style={{
              color: colors.text.secondary,
              textAlign: 'center',
              marginBottom: spacing.md,
            }}
          >
            {t(
              'business.addItem.building.failedBody',
              'Check your connection and try again. Your photos are still here.'
            )}
          </Text>
          <Button
            mode="contained"
            icon="refresh"
            onPress={onRetry}
            style={swiftRadius.button}
            contentStyle={styles.btn}
          >
            {t('business.addItem.building.retry', 'Try again')}
          </Button>
          <Button
            mode="text"
            onPress={onBackToPhotos}
            style={{ marginTop: spacing.xs }}
          >
            {t('business.addItem.building.backToPhotos', 'Back to photos')}
          </Button>
        </View>
      ) : timedOut ? (
        <Text
          variant="bodySmall"
          style={{
            color: colors.text.secondary,
            textAlign: 'center',
            marginTop: spacing.md,
          }}
        >
          {t(
            'business.addItem.building.slow',
            'Taking longer than usual. We’ll keep going.'
          )}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  photo: { borderRadius: 24, overflow: 'hidden' },
  scan: {
    position: 'absolute',
    left: 10,
    right: 10,
    height: 4,
    borderRadius: 2,
    shadowColor: '#F5B91E',
    shadowOpacity: 0.8,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
  },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  lineIcon: { width: 22, alignItems: 'center' },
  btn: { minHeight: 52 },
});
