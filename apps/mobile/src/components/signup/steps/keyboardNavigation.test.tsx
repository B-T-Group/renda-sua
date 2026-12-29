import Module from 'node:module';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  dismiss: vi.fn(),
  focused: [] as string[],
}));

vi.mock('react-native', async () => {
  const ReactModule = await import('react');
  const TextInput = ReactModule.forwardRef<
    { focus: () => void },
    Record<string, unknown>
  >(function MockTextInput(props, ref) {
    ReactModule.useImperativeHandle(ref, () => ({
      focus: () => {
        state.focused.push(String(props.accessibilityLabel ?? props.label));
      },
    }));
    return ReactModule.createElement('TextInput', props);
  });
  return {
    FlatList: 'FlatList',
    Keyboard: { dismiss: state.dismiss },
    LayoutAnimation: {
      configureLayoutAnimation: () => undefined,
      configureNext: () => undefined,
    },
    Platform: {
      OS: 'ios',
      select: (o: Record<string, unknown>) => o.ios ?? o.default,
    },
    Pressable: 'Pressable',
    StyleSheet: { create: (s: unknown) => s, hairlineWidth: 1 },
    Text: 'Text',
    TextInput,
    UIManager: {},
    View: 'View',
  };
});
vi.mock('react-native-paper', async () => {
  const ReactModule = await import('react');
  const rn = await import('react-native');
  const TextInput = Object.assign(
    ReactModule.forwardRef<{ focus: () => void }, Record<string, unknown>>(
      function PaperInput(props, ref) {
        return (
          <rn.TextInput
            {...(props as import('react-native').TextInputProps)}
            ref={ref as React.Ref<import('react-native').TextInput>}
          />
        );
      }
    ),
    { Icon: 'Icon' }
  );
  return {
    ActivityIndicator: 'ActivityIndicator',
    HelperText: 'HelperText',
    Button: 'Button',
    Text: 'Text',
    TextInput,
  };
});
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    i18n: { language: 'en' },
    t: (key: string, fallback?: unknown) =>
      typeof fallback === 'string' ? fallback : key,
  }),
}));
vi.mock('@expo/vector-icons/MaterialCommunityIcons', () => ({
  default: 'Icon',
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));
vi.mock('../../common/AppModal', () => ({ AppModal: 'AppModal' }));
vi.mock('../../forms/SearchablePickerModal', () => ({
  SearchablePickerModal: 'SearchablePickerModal',
}));
vi.mock('../../../hooks/useSupportedCountries', () => ({
  useSupportedCountries: () => ({ allowedIsos: ['CA', 'CM'] }),
}));
vi.mock('@/hooks/useAgentReferralLookup', () => ({
  useAgentReferralLookup: () => ({ result: null, loading: false, error: null }),
}));
vi.mock('../../../contexts/ThemeContext', () => {
  const theme = {
    colors: {
      border: '#ccc',
      disabled: '#eee',
      divider: '#ddd',
      error: { main: '#f00' },
      pageBackground: '#fff',
      primary: { main: '#00f' },
      primaryTint: '#eef',
      success: { main: '#0a0' },
      surface: '#fff',
      text: { primary: '#000', secondary: '#555', disabled: '#999' },
    },
    typography: { body1: {}, body2: {}, subtitle2: {} },
    borderRadius: { md: 12 },
    spacing: { xs: 4, sm: 8, md: 12, lg: 16 },
  };
  return { useTheme: () => theme };
});

import { TextInput } from 'react-native';
vi.mock('../../../theme', () => ({
  spacing: { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16 },
}));

import PhoneNumberInput from '../../PhoneNumberInput';
import {
  useKeyboardFieldNavigation,
  type KeyboardField,
} from '../../../hooks/useKeyboardFieldNavigation';
import { ContactStep, type ContactStepProps } from './ContactStep';
import { PersonasStep } from './PersonasStep';

type Node = {
  type: unknown;
  props: Record<string, unknown> & {
    accessibilityLabel?: string;
    label?: string;
    onSubmitEditing?: () => void;
  };
  findAll: (fn: (n: Node) => boolean) => Node[];
};
type Renderer = {
  root: Node;
  update: (el: React.ReactElement) => void;
  unmount: () => void;
};
const tr = Module.createRequire(import.meta.url)('react-test-renderer') as {
  create: (el: React.ReactElement) => Renderer;
  act: (cb: () => void | Promise<void>) => Promise<void>;
};

let current: Renderer | null = null;

async function mount(el: React.ReactElement) {
  await tr.act(async () => {
    if (current) current.update(el);
    else current = tr.create(el);
  });
}
function inputs(): Node[] {
  return current?.root.findAll((n) => n.type === 'TextInput') ?? [];
}
function input(label: string): Node {
  const found = inputs().find(
    (n) => n.props.accessibilityLabel === label || n.props.label === label
  );
  if (!found) throw new Error('Input not found: ' + label);
  return found;
}
async function submit(label: string) {
  await tr.act(async () => {
    input(label).props.onSubmitEditing?.();
  });
}

const noop = () => undefined;
const contactProps: ContactStepProps = {
  country: 'CA',
  countryLabel: 'Canada',
  countryRows: [],
  countryPickerOpen: false,
  onOpenCountryPicker: noop,
  onCloseCountryPicker: noop,
  onSelectCountry: noop,
  firstName: 'Sam',
  lastName: '',
  email: '',
  phoneCountry: 'CA',
  phoneNationalDigits: '',
  emailTaken: false,
  checkingEmail: false,
  onChangeFirstName: noop,
  onChangeLastName: noop,
  onChangeEmail: noop,
  onChangePhoneCountry: noop,
  onChangePhoneNationalDigits: noop,
};

beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  state.dismiss.mockClear();
  state.focused = [];
});
afterEach(async () => {
  if (current) await tr.act(async () => current?.unmount());
  current = null;
});

describe('signup keyboard navigation', () => {
  it('moves from first name to last name, email and the existing phone input', async () => {
    await mount(<ContactStep {...contactProps} />);

    for (const label of ['First name', 'Last name', 'Email']) {
      expect(input(label).props.returnKeyType).toBe('next');
      expect(input(label).props.submitBehavior).toBe('submit');
      await submit(label);
    }
    expect(state.focused).toEqual(['Last name', 'Email', 'auth.phone']);
    expect(state.dismiss).not.toHaveBeenCalled();

    const phone = input('auth.phone');
    expect(phone.props.keyboardType).toBe('phone-pad');
    expect(phone.props.returnKeyType).toBe('done');
    await submit('auth.phone');
    expect(state.dismiss).toHaveBeenCalledTimes(1);
  });

  it('keeps signup fields disabled while submitting', async () => {
    await mount(<ContactStep {...contactProps} disabled />);
    for (const label of ['First name', 'Last name', 'Email', 'auth.phone']) {
      expect(input(label).props.editable).toBe(false);
    }
  });

  it('moves from the business name to the website, then Done until the referral field is opened', async () => {
    const props = {
      personas: ['business' as const],
      businessName: '',
      referralAgentCode: '',
      onTogglePersona: noop,
      onChangeBusinessName: noop,
      onChangeBusinessWebsite: noop,
      onChangeReferralAgentCode: noop,
    };
    await mount(<PersonasStep {...props} />);
    // The optional website field follows the business name.
    expect(input('Business name').props.returnKeyType).toBe('next');
    await submit('Business name');
    expect(state.focused).toEqual(['Website (optional)']);
    expect(input('Website (optional)').props.returnKeyType).toBe('done');
    await submit('Website (optional)');
    expect(state.dismiss).toHaveBeenCalledTimes(1);

    await tr.act(async () => current?.unmount());
    current = null;
    state.focused = [];
    await mount(<PersonasStep {...props} referralAgentCode="ABC" />);
    expect(input('Business name').props.returnKeyType).toBe('next');
    await submit('Business name');
    expect(state.focused).toEqual(['Website (optional)']);
    expect(input('Website (optional)').props.returnKeyType).toBe('next');
    await submit('Website (optional)');
    expect(state.focused).toEqual(['Website (optional)', 'Referral code (optional)']);
    expect(input('Referral code (optional)').props.returnKeyType).toBe('done');
  });

  it('preserves the phone input default submit behavior', async () => {
    const onSubmit = vi.fn();
    await mount(
      <PhoneNumberInput
        countryIso="CA"
        nationalDigits=""
        onCountryIsoChange={noop}
        onNationalDigitsChange={noop}
        onSubmitEditing={onSubmit}
      />
    );
    expect(input('auth.phone').props.returnKeyType).toBe('go');
    await submit('auth.phone');
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});

type FieldName = 'first' | 'middle' | 'notes' | 'last';

function Harness({
  fields,
  unmounted = [],
}: {
  fields: KeyboardField<FieldName>[];
  unmounted?: FieldName[];
}) {
  const keyboard = useKeyboardFieldNavigation(fields);
  return (
    <>
      {fields
        .filter((f) => !unmounted.includes(f.name))
        .map((f) => (
          <TextInput
            key={f.name}
            accessibilityLabel={f.name}
            {...keyboard(f.name)}
          />
        ))}
    </>
  );
}

describe('useKeyboardFieldNavigation', () => {
  it('skips hidden or disabled fields and unmounted inputs', async () => {
    const fields: KeyboardField<FieldName>[] = [
      { name: 'first' },
      { name: 'middle', available: false },
      { name: 'notes', multiline: true },
      { name: 'last' },
    ];
    await mount(<Harness fields={fields} />);
    await submit('first');
    expect(state.focused).toEqual(['notes']);

    await mount(<Harness fields={fields} unmounted={['notes']} />);
    await submit('first');
    expect(state.focused).toEqual(['notes', 'last']);
  });

  it('leaves multiline fields unchanged while allowing navigation into them', async () => {
    await mount(
      <Harness
        fields={[
          { name: 'first' },
          { name: 'notes', multiline: true },
          { name: 'last' },
        ]}
      />
    );
    const notes = input('notes');
    expect(notes.props.returnKeyType).toBeUndefined();
    expect(notes.props.submitBehavior).toBeUndefined();
    expect(notes.props.onSubmitEditing).toBeUndefined();
    await submit('first');
    expect(state.focused).toEqual(['notes']);
  });

  it('updates the final field when following fields disappear', async () => {
    await mount(<Harness fields={[{ name: 'first' }, { name: 'last' }]} />);
    expect(input('first').props.returnKeyType).toBe('next');

    await mount(
      <Harness
        fields={[{ name: 'first' }, { name: 'last', available: false }]}
      />
    );
    expect(input('first').props.returnKeyType).toBe('done');
    expect(input('first').props.submitBehavior).toBe('blurAndSubmit');
    await submit('first');
    expect(state.focused).toEqual([]);
    expect(state.dismiss).toHaveBeenCalledTimes(1);
  });
});
