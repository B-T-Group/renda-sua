import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import Animated from 'react-native-reanimated';
import { useTheme } from '@/contexts/ThemeContext';
import { brandFaceStyle, fontFamily } from '@/theme/fonts';
import { useReducedMotion } from '@/theme/motionHooks';
import { haptics } from '@/services/haptics';
import { BrandCheetah } from '@/components/ftue/CheetahTrail';
import { FtueCta } from '@/components/ftue/FtueCta';
import { useFinalCardTitle } from '@/components/ftue/moments/FinalMoments';
import { Avatar, P, Pill, useSettleIn } from '@/components/ftue/moments/primitives';
import {
  PERSONALIZE_MAX_LENGTH,
  citySuggestionsFor,
  cleanPersonalValue,
  initialOf,
  personalizeKindFor,
  personalizeRequiresValue,
  storeDisplayName,
} from '@/constants/ftuePersonalize';
import type { PersonaIntent } from '@/constants/onboarding';
import { ROLE_INTRO_BADGE, type RoleIntroTrack } from '@/constants/roleIntro';
import { getDeviceDefaultCountryCode } from '@/utils/deviceDefaultCountry';

type Props = {
  intent: PersonaIntent;
  track: RoleIntroTrack;
  initialValue?: string;
  /** Called with the cleaned answer, or '' when skipped. */
  onSubmit: (value: string) => void;
  onBack: () => void;
};

const COPY = {
  storeName: { q: 'What’s your store called?', label: 'Store name', ph: 'Mama Ngono', hint: 'You can change it any time.' },
  city: { q: 'Where are you shopping?', label: 'City', ph: 'Douala', hint: 'We’ll show you items near you.' },
  firstName: { q: 'What should we call you?', label: 'First name', ph: 'Marie', hint: 'You can change it any time.' },
} as const;

/**
 * One question right after the role pick (pre-signup): store name, first name or city.
 * The answer personalises the last intro slide and prefills signup. Local only.
 */
export function PersonalizeScreen({ intent, track, initialValue = '', onSubmit, onBack }: Props) {
  const { t } = useTranslation();
  const { colors, spacing, swiftRadius } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const compact = height < 700;
  const reduced = useReducedMotion();
  const kind = personalizeKindFor(intent) ?? 'firstName';
  const copy = COPY[kind];
  const [value, setValue] = useState(initialValue);
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<TextInput>(null);
  const cities = useMemo(() => (kind === 'city' ? citySuggestionsFor(getDeviceDefaultCountryCode()) : []), [kind]);
  const clean = cleanPersonalValue(value);
  const required = personalizeRequiresValue(kind);
  const blocked = required && !clean;
  const preview = useFinalCardTitle(track, clean);
  const badge = ROLE_INTRO_BADGE[track];
  const enter = useSettleIn(true, reduced, 0);
  const enterPreview = useSettleIn(true, reduced, 220);
  const placeholder = kind === 'city' ? cities[0] ?? copy.ph : t(`ftue.personalize.${kind}.placeholder`, copy.ph);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => sub.remove();
  }, [onBack]);

  const submit = useCallback(() => {
    if (blocked) return;
    onSubmit(clean);
  }, [blocked, clean, onSubmit]);

  const skip = useCallback(() => onSubmit(''), [onSubmit]);

  const pickCity = (c: string) => {
    void haptics.selection();
    setValue(c);
  };

  return (
    <KeyboardAvoidingView
      style={[styles.root, { backgroundColor: colors.surface }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      testID="ftue-personalize"
    >
      <View style={[styles.topBar, { paddingTop: insets.top + 6, paddingHorizontal: spacing.md }]}>
        <Pressable
          onPress={onBack}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('ftue.personalize.back', 'Back')}
          style={[styles.iconBtn, swiftRadius.button, { backgroundColor: colors.primaryTint }]}
          testID="ftue-personalize-back"
        >
          <MaterialCommunityIcons name="chevron-left" size={24} color={colors.primary.main} />
        </Pressable>
        <View style={[styles.badge, swiftRadius.button, { backgroundColor: colors.primaryTint }]}>
          <Text style={[styles.badgeText, { color: colors.primary.dark }]}>{t(badge.key, badge.label)}</Text>
        </View>
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={[styles.content, { paddingHorizontal: spacing.lg, paddingTop: compact ? spacing.sm : spacing.xl }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Animated.View style={enter}>
          <BrandCheetah width={56} color={colors.primary.main} />
          <Text
            accessibilityRole="header"
            style={[styles.q, compact && styles.qCompact, { color: colors.text.primary }]}
            testID="ftue-personalize-question"
          >
            {t(`ftue.personalize.${kind}.question`, copy.q)}
          </Text>
          <Text nativeID="ftue-personalize-label" style={[styles.label, { color: colors.primary.dark }]}>
            {t(`ftue.personalize.${kind}.label`, copy.label)}
          </Text>
          <TextInput
            ref={inputRef}
            value={value}
            onChangeText={setValue}
            placeholder={placeholder}
            placeholderTextColor={colors.text.disabled}
            maxLength={PERSONALIZE_MAX_LENGTH}
            autoCapitalize="words"
            autoCorrect={false}
            autoComplete={kind === 'firstName' ? 'given-name' : 'off'}
            textContentType={kind === 'firstName' ? 'givenName' : kind === 'city' ? 'addressCity' : 'organizationName'}
            returnKeyType="done"
            onSubmitEditing={submit}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            accessibilityLabel={t(`ftue.personalize.${kind}.label`, copy.label)}
            accessibilityLabelledBy="ftue-personalize-label"
            style={[
              styles.input,
              swiftRadius.button,
              {
                color: colors.text.primary,
                backgroundColor: colors.surface,
                borderColor: focused ? colors.primary.main : colors.border,
              },
            ]}
            testID="ftue-personalize-input"
          />
          <Text style={[styles.hint, { color: colors.text.secondary }]}>
            {t(`ftue.personalize.${kind}.hint`, copy.hint)}
          </Text>
          {cities.length ? (
            <View style={styles.sugg}>
              {cities.map((c) => {
                const on = clean === c;
                return (
                  <Pressable
                    key={c}
                    onPress={() => pickCity(c)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    style={[styles.sg, swiftRadius.button, { backgroundColor: on ? colors.accent.main : colors.primaryTint }]}
                    testID={`ftue-city-${c}`}
                  >
                    <Text style={[styles.sgText, { color: on ? colors.accent.ink : colors.primary.dark }]}>{c}</Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </Animated.View>

        <Animated.View style={[styles.preview, enterPreview, { borderColor: colors.border }]} testID="ftue-personalize-preview">
          <Text style={[styles.previewLabel, { color: colors.text.secondary }]}>{t('ftue.personalize.preview', 'Live preview')}</Text>
          <View style={styles.previewRow}>
            {track === 'client' ? (
              <View style={styles.previewPin}>
                <MaterialCommunityIcons name="map-marker" size={14} color="#FFFFFF" />
              </View>
            ) : (
              <Avatar
                letter={track === 'agent' ? initialOf(clean, 'A') : initialOf(storeDisplayName(clean), 'R')}
                size={30}
              />
            )}
            <Text style={[styles.previewTitle, { color: colors.text.primary }]} numberOfLines={2}>
              {preview}
            </Text>
            {track === 'business' || track === 'rent' ? (
              <Pill label={t('roleIntro.final.open', 'Open')} bg="#E6F4F1" fg={P.ok} dot={P.ok} />
            ) : null}
          </View>
        </Animated.View>
      </ScrollView>

      <View style={[styles.footer, { paddingHorizontal: spacing.lg, paddingBottom: insets.bottom + (compact ? spacing.sm : spacing.md) }]}>
        <FtueCta
          label={t('ftue.personalize.continue', 'Continue')}
          arrow
          disabled={blocked}
          onPress={submit}
          reduced={reduced}
          compact={compact}
          testID="ftue-personalize-continue"
        />
        <Pressable onPress={skip} hitSlop={8} accessibilityRole="button" style={styles.skipBtn} testID="ftue-personalize-skip">
          <Text style={[styles.skip, { color: colors.primary.main }]}>{t('ftue.personalize.skip', 'Skip for now')}</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  iconBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  badge: { paddingHorizontal: 12, paddingVertical: 6 },
  badgeText: { fontSize: 13, ...brandFaceStyle(600) },
  content: { paddingBottom: 16 },
  q: { fontFamily: fontFamily.displayBold, fontSize: 28, lineHeight: 34, letterSpacing: -0.6, marginTop: 14 },
  qCompact: { fontSize: 24, lineHeight: 29 },
  label: { fontSize: 12.5, marginTop: 20, ...brandFaceStyle(700) },
  input: {
    marginTop: 6,
    height: 54,
    borderWidth: 2,
    paddingHorizontal: 16,
    fontSize: 18,
    fontFamily: fontFamily.display,
  },
  hint: { fontSize: 13, lineHeight: 18, marginTop: 8, ...brandFaceStyle(400) },
  sugg: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  sg: { paddingHorizontal: 14, paddingVertical: 9, minHeight: 36 },
  sgText: { fontSize: 13.5, ...brandFaceStyle(600) },
  preview: {
    marginTop: 22,
    borderWidth: 2,
    borderStyle: 'dashed',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 7,
    borderBottomRightRadius: 18,
    borderBottomLeftRadius: 7,
  },
  previewLabel: { fontSize: 11.5, ...brandFaceStyle(600) },
  previewRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 },
  previewPin: { width: 30, height: 30, borderRadius: 15, backgroundColor: P.blue, alignItems: 'center', justifyContent: 'center' },
  previewTitle: { flex: 1, fontSize: 15, lineHeight: 20, fontFamily: fontFamily.displayBold },
  footer: { gap: 6, paddingTop: 8 },
  skipBtn: { alignSelf: 'center', minHeight: 40, justifyContent: 'center', paddingHorizontal: 12 },
  skip: { fontSize: 15, ...brandFaceStyle(600) },
});

export default PersonalizeScreen;
