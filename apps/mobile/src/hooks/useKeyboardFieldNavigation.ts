import { useRef } from 'react';
import { Keyboard } from 'react-native';

/** Shared by native TextInput and React Native Paper inputs. */
export interface KeyboardFieldHandle {
  focus: () => void;
}

export interface KeyboardField<K extends string = string> {
  name: K;
  /** Set to false when the field is hidden, disabled or read-only. */
  available?: boolean;
  /** Multiline fields can receive focus, but Return still inserts a newline. */
  multiline?: boolean;
}

export interface KeyboardFieldProps {
  ref: (node: KeyboardFieldHandle | null) => void;
  returnKeyType?: 'next' | 'done';
  submitBehavior?: 'submit' | 'blurAndSubmit';
  onSubmitEditing?: () => void;
}

/**
 * Chains the keyboard return key through a form's fields, in visual order.
 * The last available single-line field dismisses the keyboard.
 */
export function useKeyboardFieldNavigation<K extends string>(
  fields: readonly KeyboardField<K>[]
): (name: K) => KeyboardFieldProps {
  const inputs = useRef(new Map<K, KeyboardFieldHandle>());
  const callbacks = useRef(
    new Map<K, (node: KeyboardFieldHandle | null) => void>()
  );

  return (name: K) => {
    let ref = callbacks.current.get(name);
    if (!ref) {
      ref = (node) => {
        if (node) inputs.current.set(name, node);
        else inputs.current.delete(name);
      };
      callbacks.current.set(name, ref);
    }

    const index = fields.findIndex((field) => field.name === name);
    if (index < 0 || fields[index].multiline) return { ref };

    const following = fields
      .slice(index + 1)
      .filter((field) => field.available !== false);

    if (following.length === 0) {
      return {
        ref,
        returnKeyType: 'done',
        submitBehavior: 'blurAndSubmit',
        onSubmitEditing: () => Keyboard.dismiss(),
      };
    }

    return {
      ref,
      returnKeyType: 'next',
      submitBehavior: 'submit',
      onSubmitEditing: () => {
        for (const field of following) {
          const input = inputs.current.get(field.name);
          if (input) {
            input.focus();
            return;
          }
        }
        Keyboard.dismiss();
      },
    };
  };
}
