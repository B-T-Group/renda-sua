import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../contexts/ThemeContext';
import { useStore } from '../../stores/RootStore';
import { PERSONA_ACCENT } from '../../constants/personaTheme';
import type { PersonaSlug } from '../../types/persona';
import type { DelegationGrant } from '../../types/delegation';
import { missingPersonas, orderedSupportedAppPersonas } from '../../utils/personaFromMe';
import { useEnrollPersonaNav } from '../../hooks/useEnrollPersonaNav';
import { MissingPersonaCard } from '../enroll/MissingPersonaCard';
import { MenuBottomSheet as BottomSheet } from './MenuBottomSheet';

const PERSONA_ICONS: Record<PersonaSlug, React.ComponentProps<typeof MaterialCommunityIcons>['name']> = {
  client: 'account-circle-outline',
  agent: 'bike-fast',
  business: 'store-outline',
};

function switchCtaKey(p: PersonaSlug): string {
  if (p === 'agent') return 'persona.switchToAgentCta';
  if (p === 'business') return 'persona.switchToBusinessCta';
  return 'persona.switchToClientCta';
}

function switchCtaDefault(p: PersonaSlug): string {
  if (p === 'agent') return 'Switch to agent';
  if (p === 'business') return 'Switch to business';
  return 'Switch to client';
}

function descriptionKey(p: PersonaSlug): string {
  if (p === 'agent') return 'persona.agentDescription';
  if (p === 'business') return 'persona.businessDescription';
  return 'persona.clientDescription';
}

function descriptionDefault(p: PersonaSlug): string {
  if (p === 'agent') return 'Deliver nearby and get paid.';
  if (p === 'business') return 'Sell from your storefront.';
  return 'Shop nearby and track delivery.';
}

function personaTitleKey(p: PersonaSlug): string {
  if (p === 'agent') return 'persona.agentTitle';
  if (p === 'business') return 'persona.businessTitle';
  return 'persona.clientTitle';
}

function personaTitleDefault(p: PersonaSlug): string {
  if (p === 'agent') return 'Agent';
  if (p === 'business') return 'Business';
  return 'Client';
}

/**
 * Single "Mode: Client" row that replaces the big mode-switch cards on persona
 * menus. Opens a sheet with the other modes, delegations, "add a role" and the
 * saved-account actions that used to be separate menu rows.
 */
function MenuModeRowBase() {
  const { t } = useTranslation();
  const { colors, spacing, swiftRadius, typography } = useTheme();
  const { persona, savedAccounts } = useStore();
  const { goToExplain } = useEnrollPersonaNav();
  const navigation = useNavigation<{ navigate: (name: string, params?: object) => void }>();
  const [open, setOpen] = useState(false);

  const busy =
    persona.pickingPersona !== null ||
    persona.pickingDelegationId !== null ||
    persona.enrollingPersona !== null;

  const enrolled = orderedSupportedAppPersonas(persona.personas);
  const missing = missingPersonas(enrolled);
  const activeDelegationId =
    persona.activeContext?.kind === 'delegation'
      ? persona.activeContext.delegationId
      : null;
  const personaTargets = enrolled.filter((p) => {
    if (persona.isDelegationContext) return true;
    return p !== persona.activePersona;
  });
  const delegationTargets = persona.delegations.filter((d) => d.id !== activeDelegationId);
  const showPersonaSwitch =
    personaTargets.length > 0 && enrolled.length + persona.delegations.length > 1;
  const showMissing = missing.length > 0 && !persona.isDelegationContext;
  const showSaved = savedAccounts.hasSavedAccounts;

  const activeDelegation = persona.isDelegationContext
    ? persona.delegations.find((d) => d.id === activeDelegationId)
    : undefined;
  const modeLabel = activeDelegation
    ? activeDelegation.locationName
    : t(personaTitleKey(persona.activePersona), personaTitleDefault(persona.activePersona));
  const accent = persona.isDelegationContext
    ? PERSONA_ACCENT.business
    : PERSONA_ACCENT[persona.activePersona] ?? colors.primary.main;

  const close = () => setOpen(false);

  const goSaved = (screen: 'SavedAccounts' | 'AccountManagement') => {
    close();
    if (screen === 'SavedAccounts') navigation.navigate(screen, { mode: 'switch' });
    else navigation.navigate(screen);
  };

  return (
    <>
      <View style={{ marginBottom: spacing.md }}>
        <View
          style={[
            styles.modeCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.divider,
              ...swiftRadius.card,
            },
          ]}
        >
          <Pressable
            onPress={() => setOpen(true)}
            accessibilityRole="button"
            testID="menu-mode-row"
            style={({ pressed }) => [
              styles.modeRow,
              { backgroundColor: colors.surface, opacity: pressed ? 0.88 : 1 },
            ]}
          >
            <View
              style={[
                styles.iconWrap,
                { backgroundColor: accent + '1a', ...swiftRadius.card, borderRadius: 10 },
              ]}
            >
              <MaterialCommunityIcons
                name={persona.isDelegationContext ? 'map-marker-outline' : PERSONA_ICONS[persona.activePersona]}
                size={20}
                color={accent}
              />
            </View>
            <Text
              variant="bodyMedium"
              style={[styles.modeLabel, { color: colors.text.primary }]}
              numberOfLines={1}
            >
              {t('menuTab.modeLabel', 'Mode: {{mode}}', { mode: modeLabel })}
            </Text>
            <Text variant="bodySmall" style={{ color: colors.primary.main, fontWeight: '600' }}>
              {t('menuTab.modeChange', 'Change')}
            </Text>
            <MaterialCommunityIcons name="chevron-right" size={20} color={colors.text.disabled} />
          </Pressable>
        </View>
      </View>

      <BottomSheet
        visible={open}
        onClose={close}
        title={t('menuTab.modeSheetTitle', 'Mode and accounts')}
      >
        <View style={{ paddingBottom: spacing.md }}>
          {showPersonaSwitch || delegationTargets.length > 0 ? (
            <>
              <Text style={[styles.sheetSection, typography.overline, { color: colors.text.secondary }]}>
                {t('menuTab.switchPersonaSection', 'Switch mode')}
              </Text>
              {showPersonaSwitch
                ? personaTargets.map((p) => (
                    <SheetOption
                      key={p}
                      icon={PERSONA_ICONS[p]}
                      accent={PERSONA_ACCENT[p]}
                      title={t(switchCtaKey(p), switchCtaDefault(p))}
                      subtitle={t(descriptionKey(p), descriptionDefault(p))}
                      busy={busy}
                      selecting={persona.pickingPersona === p}
                      onPress={() => {
                        close();
                        void persona.selectPersona(p);
                      }}
                    />
                  ))
                : null}
              {delegationTargets.map((d: DelegationGrant) => (
                <SheetOption
                  key={d.id}
                  icon="map-marker-outline"
                  accent={PERSONA_ACCENT.business}
                  title={t('delegation.switchToLocation', 'Manage {{location}}', {
                    location: d.locationName,
                  })}
                  subtitle={d.businessName + (d.role?.name ? ` · ${d.role.name}` : '')}
                  busy={busy}
                  selecting={persona.pickingDelegationId === d.id}
                  onPress={() => {
                    close();
                    void persona.selectDelegation(d.id);
                  }}
                />
              ))}
            </>
          ) : null}

          {showMissing ? (
            <>
              <Text style={[styles.sheetSection, typography.overline, { color: colors.text.secondary }]}>
                {t('enrollPersona.addRoleSection', 'Add a role')}
              </Text>
              {missing.map((p) => (
                <View key={p} style={{ marginBottom: 10 }}>
                  <MissingPersonaCard
                    persona={p}
                    loading={persona.enrollingPersona === p}
                    disabled={busy}
                    onPress={() => {
                      close();
                      goToExplain(p);
                    }}
                  />
                </View>
              ))}
            </>
          ) : null}

          {showSaved ? (
            <>
              <Text style={[styles.sheetSection, typography.overline, { color: colors.text.secondary }]}>
                {t('savedAccounts.switchTitle', 'Switch account')}
              </Text>
              <SheetOption
                icon="account-switch-outline"
                accent={colors.primary.main}
                title={t('savedAccounts.switchAccount', 'Switch account')}
                subtitle={t('savedAccounts.switchAccountSubtitle', 'Choose another saved account')}
                busy={false}
                selecting={false}
                onPress={() => goSaved('SavedAccounts')}
              />
              <SheetOption
                icon="account-cog-outline"
                accent={colors.primary.main}
                title={t('savedAccounts.manageAccounts', 'Manage saved accounts')}
                subtitle={t(
                  'savedAccounts.manageAccountsSubtitle',
                  'Rename, remove, or update biometrics'
                )}
                busy={false}
                selecting={false}
                onPress={() => goSaved('AccountManagement')}
              />
            </>
          ) : null}

          {!showPersonaSwitch &&
          delegationTargets.length === 0 &&
          !showMissing &&
          !showSaved ? (
            <Text variant="bodyMedium" style={{ color: colors.text.secondary }}>
              {t('menuTab.modeSheetEmpty', 'You are using your only mode.')}
            </Text>
          ) : null}
        </View>
      </BottomSheet>
    </>
  );
}

function SheetOption({
  icon,
  accent,
  title,
  subtitle,
  busy,
  selecting,
  onPress,
}: {
  icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
  accent: string;
  title: string;
  subtitle?: string;
  busy: boolean;
  selecting: boolean;
  onPress: () => void;
}) {
  const { colors, typography, borderRadius } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.option,
        {
          backgroundColor: colors.surface,
          borderRadius: borderRadius.lg,
          borderColor: colors.divider,
          borderLeftColor: accent,
          opacity: pressed ? 0.92 : busy && !selecting ? 0.55 : 1,
        },
      ]}
    >
      <MaterialCommunityIcons name={icon} size={22} color={accent} />
      <View style={styles.textCol}>
        <Text style={[typography.subtitle2, { color: colors.text.primary }]} numberOfLines={2}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={[typography.caption, { color: colors.text.secondary }]} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {selecting ? (
        <ActivityIndicator size="small" color={colors.primary.main} />
      ) : (
        <MaterialCommunityIcons name="chevron-right" size={20} color={colors.text.disabled} />
      )}
    </Pressable>
  );
}

export const MenuModeRow = observer(MenuModeRowBase);

const styles = StyleSheet.create({
  modeCard: { borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  modeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    minHeight: 56,
    gap: 12,
  },
  iconWrap: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeLabel: { flex: 1, fontWeight: '600' },
  sheetSection: { marginBottom: 10, marginTop: 4, letterSpacing: 0.8 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderLeftWidth: 4,
    gap: 12,
  },
  textCol: { flex: 1, minWidth: 0 },
});
