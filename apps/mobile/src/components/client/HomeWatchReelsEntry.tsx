import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import { PERSONA_ACCENT } from '../../constants/personaTheme';
import { ReelsTabIcon } from '../reels/ReelsTabIcon';

type Props = {
  visible: boolean;
  onPress: () => void;
};

/** Compact Shop-lane entry that opens the Reels tab when the market has feed content. */
export function HomeWatchReelsEntry({ visible, onPress }: Props) {
  const { t } = useTranslation();
  const { colors, borderRadius, spacing } = useTheme();
  const accent = PERSONA_ACCENT.client;

  if (!visible) return null;

  const title = t('home.watchReels.title', 'Watch short videos');
  const body = t(
    'home.watchReels.body',
    'See products in motion from stores near you'
  );

  return (
    <View style={{ paddingHorizontal: spacing.md, paddingBottom: spacing.md }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title}. ${body}`}
        onPress={onPress}
        style={[
          styles.row,
          {
            borderRadius: borderRadius.lg,
            borderColor: accent + '40',
            backgroundColor: accent + '12',
            padding: spacing.md,
          },
        ]}
      >
        <ReelsTabIcon color={accent} size={36} />
        <View style={styles.copy}>
          <Text
            variant="titleSmall"
            style={[styles.title, { color: colors.text.primary }]}
          >
            {title}
          </Text>
          <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
            {body}
          </Text>
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    gap: 12,
  },
  copy: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
  },
  title: {
    fontWeight: '600',
    marginBottom: 2,
  },
});
