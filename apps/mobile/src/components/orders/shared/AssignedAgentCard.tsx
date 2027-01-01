import React, { useState, type ReactNode } from 'react';
import { Alert, Image, Linking, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../contexts/ThemeContext';
import {
  agentCallUrl,
  agentCardStatus,
  formatAgentRating,
  visibleAgentCard,
  type AgentCardOrder,
} from '../../../utils/assignedAgentCard';
import { AppButton } from '../../common/AppButton';

export interface AssignedAgentCardProps {
  order: AgentCardOrder;
  viewer: 'client' | 'business';
  onMessage: () => void;
  /** Existing journey details shown inside the same card instead of a second hero. */
  children?: ReactNode;
  marginBottom?: number;
}

/** Shared by the client and business order details. */
export function AssignedAgentCard({
  order,
  viewer,
  onMessage,
  children,
  marginBottom,
}: AssignedAgentCardProps) {
  const { t, i18n } = useTranslation();
  const { colors, spacing, borderRadius, shadows } = useTheme();
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);
  const agent = visibleAgentCard(order);
  if (!agent) return null;

  const name =
    agent.display_name?.trim() ||
    t('assignedAgentCard.fallbackName', 'Your delivery agent');
  const photo =
    agent.profile_picture_url && agent.profile_picture_url !== failedPhoto
      ? agent.profile_picture_url
      : null;
  const callUrl = agentCallUrl(agent.phone_number);
  const status = agentCardStatus(order, viewer);
  const statusText = t(status.key, status.fallback);

  const call = async () => {
    if (!callUrl) return;
    try {
      await Linking.openURL(callUrl);
    } catch {
      Alert.alert(
        t('assignedAgentCard.callFailedTitle', 'Unable to start the call'),
        t(
          'assignedAgentCard.callFailed',
          'Send a message to your delivery agent instead.'
        )
      );
    }
  };

  return (
    <View
      testID="assigned-agent-card"
      style={[
        shadows.sm,
        {
          borderWidth: 1,
          borderLeftWidth: 4,
          borderColor: colors.divider,
          borderLeftColor: colors.success.main,
          backgroundColor: colors.surface,
          borderRadius: borderRadius.md,
          padding: spacing.md,
          gap: spacing.md,
          marginBottom,
        },
      ]}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.sm + 4,
        }}
      >
        {photo ? (
          <Image
            key={agent.agent_id}
            testID="assigned-agent-photo"
            source={{ uri: photo }}
            accessibilityLabel={t('assignedAgentCard.photo', {
              defaultValue: 'Photo of {{name}}',
              name,
            })}
            onError={() => setFailedPhoto(photo)}
            style={{
              width: 60,
              height: 60,
              borderRadius: 30,
              backgroundColor: colors.primaryTint,
            }}
          />
        ) : (
          <View
            testID="assigned-agent-default-avatar"
            style={{
              width: 60,
              height: 60,
              borderRadius: 30,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: colors.primaryTint,
            }}
          >
            <MaterialCommunityIcons
              name="account"
              size={36}
              color={colors.primary.main}
            />
          </View>
        )}
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Text variant="labelSmall" style={{ color: colors.text.secondary }}>
            {t('assignedAgentCard.label', 'Delivery agent')}
          </Text>
          <Text
            variant="titleMedium"
            style={{ color: colors.text.primary, fontWeight: '700' }}
          >
            {name}
          </Text>
          {agent.is_verified || agent.rating ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                flexWrap: 'wrap',
                columnGap: 10,
                rowGap: 3,
              }}
            >
              {agent.is_verified ? (
                <View
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}
                >
                  <MaterialCommunityIcons
                    name="check-decagram"
                    size={16}
                    color={colors.success.main}
                  />
                  <Text
                    variant="labelMedium"
                    style={{ color: colors.success.dark }}
                  >
                    {t('assignedAgentCard.verified', 'Verified')}
                  </Text>
                </View>
              ) : null}
              {agent.rating ? (
                <View
                  accessible
                  accessibilityLabel={t('assignedAgentCard.ratingA11y', {
                    defaultValue:
                      'Rating {{rating}} out of 5, {{count}} ratings',
                    rating: formatAgentRating(
                      agent.rating.average,
                      i18n.language
                    ),
                    count: agent.rating.count,
                  })}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}
                >
                  <MaterialCommunityIcons
                    name="star"
                    size={16}
                    color={colors.warning.main}
                  />
                  <Text
                    variant="labelMedium"
                    style={{ color: colors.text.secondary }}
                  >
                    {formatAgentRating(agent.rating.average, i18n.language)} (
                    {agent.rating.count})
                  </Text>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      </View>

      {children ? (
        <View style={{ gap: 4 }}>{children}</View>
      ) : (
        <Text variant="bodyMedium" style={{ color: colors.text.primary }}>
          {statusText}
        </Text>
      )}

      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        {callUrl ? (
          <View style={{ flex: 1 }}>
            <AppButton
              fullWidth
              size="medium"
              variant="outline"
              icon="phone"
              label={t('assignedAgentCard.call', 'Call')}
              accessibilityLabel={t('assignedAgentCard.callA11y', {
                defaultValue: 'Call {{name}}',
                name,
              })}
              onPress={() => void call()}
            />
          </View>
        ) : null}
        <View style={{ flex: 1 }}>
          <AppButton
            fullWidth
            size="medium"
            variant="secondary"
            icon="message-text-outline"
            label={t('assignedAgentCard.message', 'Message')}
            accessibilityLabel={t('assignedAgentCard.messageA11y', {
              defaultValue: 'Send a message about this order',
            })}
            onPress={onMessage}
          />
        </View>
      </View>
    </View>
  );
}
