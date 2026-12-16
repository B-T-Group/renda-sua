import { ConfirmPhoneDialog } from './ConfirmPhoneDialog';

export interface AddProfilePhoneDialogProps {
  visible: boolean;
  defaultCountry?: string | null;
  onDismiss: () => void;
  onSaved: () => void;
  /** Called after the number is confirmed by code (saved as verified). Defaults to `onSaved`. */
  onConfirmed?: () => void;
  /** Hint under the number about saving without confirming (defaults to the general one). */
  skipHint?: string;
}

/**
 * Add the account phone. Since backend #1131 a number added here is saved only after a code
 * confirms it (so it can be used to sign in); "Save without confirming" keeps the old
 * unverified save (`POST /users/me/phone`) for contact and payments.
 */
export function AddProfilePhoneDialog({
  visible,
  defaultCountry,
  onDismiss,
  onSaved,
  onConfirmed,
  skipHint,
}: AddProfilePhoneDialogProps) {
  return (
    <ConfirmPhoneDialog
      visible={visible}
      defaultCountry={defaultCountry}
      allowSkip
      skipHint={skipHint}
      onDismiss={onDismiss}
      onConfirmed={() => (onConfirmed ?? onSaved)()}
      onSavedUnverified={() => onSaved()}
    />
  );
}

