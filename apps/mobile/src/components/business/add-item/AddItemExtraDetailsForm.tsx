import React, { useEffect, useState } from 'react';
import {
  BackHandler,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button, Text, TextInput } from 'react-native-paper';
import { useTheme } from '../../../contexts/ThemeContext';
import { fontFamily } from '../../../theme/fonts';

export interface ExtraDetailsInput {
  name: string;
  details?: string;
}

export interface AddItemExtraDetailsFormProps {
  photoUri?: string | null;
  initialName?: string;
  initialDetails?: string;
  retryingWithDetails?: boolean;
  /** Opened voluntarily from the photo step: save details and return to photos. */
  fromPhotos?: boolean;
  onRetryWithDetails?: (input: ExtraDetailsInput) => void;
  onContinueManually?: (input: ExtraDetailsInput) => void;
  onBackToPhotos?: () => void;
}

/** Shared "Tell us a bit more" form, used before analysis and after AI cannot autofill. */
export function AddItemExtraDetailsForm({
  photoUri,
  initialName = '',
  initialDetails = '',
  retryingWithDetails = false,
  fromPhotos = false,
  onRetryWithDetails,
  onContinueManually,
  onBackToPhotos,
}: AddItemExtraDetailsFormProps) {
  const { t } = useTranslation();
  const { colors, spacing, swiftRadius } = useTheme();
  const [extraName, setExtraName] = useState(initialName);
  const [extraDetails, setExtraDetails] = useState(initialDetails);

  useEffect(() => {
    if (initialName && !extraName) {
      setExtraName(initialName);
    }
  }, [initialName, extraName]);

  useEffect(() => {
    if (!fromPhotos || !onBackToPhotos) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onBackToPhotos();
      return true;
    });
    return () => sub.remove();
  }, [fromPhotos, onBackToPhotos]);

  const canRetryWithDetails =
    extraName.trim().length > 0 && !retryingWithDetails;
  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={[
          styles.promptRoot,
          { padding: spacing.lg, gap: spacing.md },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.promptHeader}>
          {photoUri ? (
            <Image
              source={{ uri: photoUri }}
              style={[
                styles.promptThumb,
                { backgroundColor: colors.primaryTint },
              ]}
            />
          ) : null}
          <View style={{ flex: 1 }}>
            <Text
              variant="headlineSmall"
              style={{
                color: colors.text.primary,
                fontFamily: fontFamily.displayBold,
              }}
            >
              {t(
                'business.addItem.building.needsDetailsTitle',
                'Tell us a bit more'
              )}
            </Text>
            <Text
              variant="bodyMedium"
              style={{ color: colors.text.secondary, marginTop: 4 }}
            >
              {fromPhotos
                ? t(
                    'business.addItem.photos.detailsSubtitle',
                    'Add the item name and any details that aren’t visible. We’ll use them with your photos to fill in the listing.'
                  )
                : t(
                    'business.addItem.building.needsDetailsSubtitle',
                    'We couldn’t identify everything from the photo alone. Add the item name so we can try again.'
                  )}
            </Text>
          </View>
        </View>

        <TextInput
          mode="outlined"
          multiline
          label={t('business.addItem.building.itemNameLabel', 'Item name')}
          placeholder={t(
            'business.addItem.building.itemNamePlaceholder',
            'e.g. Samsung Galaxy A15 128GB, Ndolé with fish'
          )}
          value={extraName}
          onChangeText={(text) => setExtraName(text.replace(/[\r\n]+/g, ' '))}
          disabled={retryingWithDetails}
          returnKeyType="next"
          testID="autofill-extra-name-input"
        />

        <TextInput
          mode="outlined"
          label={t(
            'business.addItem.building.extraDetailsLabel',
            'Extra details (optional)'
          )}
          placeholder={t(
            'business.addItem.building.extraDetailsPlaceholder',
            'Brand, size, flavor or condition'
          )}
          value={extraDetails}
          onChangeText={setExtraDetails}
          disabled={retryingWithDetails}
          multiline
          numberOfLines={2}
          testID="autofill-extra-details-input"
        />

        <View style={{ marginTop: spacing.xs, gap: spacing.xs }}>
          <Button
            mode="contained"
            icon={
              retryingWithDetails
                ? undefined
                : fromPhotos
                ? 'check'
                : 'auto-fix'
            }
            loading={retryingWithDetails}
            disabled={!canRetryWithDetails}
            onPress={() =>
              onRetryWithDetails?.({
                name: extraName,
                details: extraDetails,
              })
            }
            style={swiftRadius.button}
            contentStyle={styles.btn}
            testID="autofill-retry-with-details-btn"
          >
            {retryingWithDetails
              ? t(
                  'business.addItem.building.retryingWithDetails',
                  'Trying again…'
                )
              : fromPhotos
              ? t('business.addItem.photos.saveDetails', 'Save details')
              : t(
                  'business.addItem.building.retryWithDetails',
                  'Retry with details'
                )}
          </Button>

          {fromPhotos ? (
            <Button
              mode="text"
              onPress={onBackToPhotos}
              testID="photo-details-cancel-btn"
            >
              {t('business.addItem.building.backToPhotos', 'Back to photos')}
            </Button>
          ) : (
            <Button
              mode="text"
              disabled={retryingWithDetails}
              onPress={() =>
                onContinueManually?.({
                  name: extraName,
                  details: extraDetails,
                })
              }
              testID="autofill-fill-manually-btn"
            >
              {t('business.addItem.building.fillManually', 'Fill in manually')}
            </Button>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  promptRoot: { flexGrow: 1, justifyContent: 'center' },
  promptHeader: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  promptThumb: { width: 72, height: 72, borderRadius: 14 },
  btn: { minHeight: 52 },
});
