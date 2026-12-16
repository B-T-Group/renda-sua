import { CatalogShortcutButton } from '../../browse/CatalogShortcutButton';

/** The Rentals lane shortcut: same button as the other lanes, plus the to-do badge. */
export function MyRentalsHeaderButton({
  label,
  badge,
  accessibilityLabel,
  onPress,
}: {
  label: string;
  badge: string | null;
  accessibilityLabel: string;
  onPress: () => void;
}) {
  return (
    <CatalogShortcutButton
      icon="calendar-check"
      label={label}
      badge={badge}
      badgeTestID="rental-my-rentals-badge"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      testID="rental-my-rentals-entry"
    />
  );
}
