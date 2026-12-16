import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Avatar, Text } from 'react-native-paper';
import { useTheme } from '../../contexts/ThemeContext';
import { spacing } from '../../theme/spacing';
import type { OrderRatingAgentProfile } from '../../types/ratingsApi';

export interface RatingAgentHeaderProps {
  agent: OrderRatingAgentProfile | null | undefined;
}

const AVATAR_SIZE = 96;

export function getAgentInitials(agent: OrderRatingAgentProfile | null | undefined): string {
  return [agent?.firstName, agent?.lastName]
    .map((part) => part?.trim().charAt(0).toUpperCase() ?? '')
    .join('');
}

/** Agent photo (or initials / courier icon fallback) and name shown above the agent rating form. */
export function RatingAgentHeader({ agent }: RatingAgentHeaderProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [imageFailed, setImageFailed] = useState(false);
  const fullName = [agent?.firstName, agent?.lastName].filter(Boolean).join(' ').trim();
  const initials = getAgentInitials(agent);
  const photoUrl = agent?.profilePictureUrl;

  return (
    <View
      style={styles.wrap}
      accessible
      accessibilityLabel={fullName || t('rating.agentFallbackName', 'Your delivery agent')}
    >
      {photoUrl && !imageFailed ? (
        <Avatar.Image
          testID="rating-agent-avatar-image"
          size={AVATAR_SIZE}
          source={{ uri: photoUrl }}
          onError={() => setImageFailed(true)}
        />
      ) : initials ? (
        <Avatar.Text
          testID="rating-agent-avatar-text"
          size={AVATAR_SIZE}
          label={initials}
          style={{ backgroundColor: colors.primary.main }}
        />
      ) : (
        <Avatar.Icon
          testID="rating-agent-avatar-icon"
          size={AVATAR_SIZE}
          icon="moped"
          style={{ backgroundColor: colors.primary.main }}
        />
      )}
      <Text variant="headlineSmall" style={[styles.name, { color: colors.text.primary }]} numberOfLines={2}>
        {fullName || t('rating.agentFallbackName', 'Your delivery agent')}
      </Text>
      {fullName ? (
        <Text variant="bodyMedium" style={{ color: colors.text.secondary }}>
          {t('rating.agentSubtitle', 'Your delivery agent')}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: spacing.xs, marginBottom: spacing.md },
  name: { textAlign: 'center', marginTop: spacing.xs },
});
