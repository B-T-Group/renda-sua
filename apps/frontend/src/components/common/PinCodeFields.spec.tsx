import { fireEvent, render, screen } from '@testing-library/react';
import React, { useState } from 'react';
import { PinCodeFields } from './PinCodeFields';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    i18n: { language: 'en' },
    t: (_k: string, d?: string, o?: Record<string, unknown>) =>
      String(d ?? _k).replace('{{count}}', String(o?.count ?? '')),
  }),
}));

function Harness({
  onChange,
  onComplete = jest.fn(),
  error = false,
}: {
  onChange: (v: string) => void;
  onComplete?: (v: string) => void;
  error?: boolean;
}) {
  const [v, setV] = useState('');
  return (
    <PinCodeFields
      value={v}
      length={4}
      autoCompleteOneTimeCode
      errorMessage={error ? 'Invalid code' : null}
      onComplete={onComplete}
      onChange={(next) => {
        setV(next);
        onChange(next);
      }}
    />
  );
}

const input = () =>
  screen.getByRole('textbox', {
    name: 'Verification code, 4 digits',
  }) as HTMLInputElement;

describe('PinCodeFields', () => {
  it('uses one input for OS autofill and completes once', () => {
    const onChange = jest.fn();
    const onComplete = jest.fn();
    render(<Harness onChange={onChange} onComplete={onComplete} />);
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    expect(input().getAttribute('autocomplete')).toBe('one-time-code');
    expect(input().getAttribute('inputmode')).toBe('numeric');
    fireEvent.change(input(), { target: { value: '4821' } });
    expect(onChange).toHaveBeenLastCalledWith('4821');
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith('4821');
    for (const digit of ['4', '8', '2', '1'])
      expect(screen.getByText(digit)).toBeTruthy();
  });

  it('typing one digit at a time and deleting still works', () => {
    const onChange = jest.fn();
    const onComplete = jest.fn();
    render(<Harness onChange={onChange} onComplete={onComplete} />);
    fireEvent.change(input(), { target: { value: '4' } });
    fireEvent.change(input(), { target: { value: '48' } });
    expect(onChange).toHaveBeenLastCalledWith('48');
    fireEvent.change(input(), { target: { value: '4' } });
    expect(onChange).toHaveBeenLastCalledWith('4');
    expect(onComplete).not.toHaveBeenCalled();
  });

  it('accepts a pasted code, including after partial entry', () => {
    const onChange = jest.fn();
    const onComplete = jest.fn();
    render(<Harness onChange={onChange} onComplete={onComplete} />);
    fireEvent.change(input(), { target: { value: '9' } });
    fireEvent.paste(input(), { clipboardData: { getData: () => ' 01-34 ' } });
    expect(onChange).toHaveBeenLastCalledWith('0134');
    expect(onComplete).toHaveBeenCalledWith('0134');
  });

  it('announces errors on the code input', () => {
    render(<Harness onChange={jest.fn()} error />);
    expect(screen.getByRole('alert').textContent).toBe('Invalid code');
    expect(input().getAttribute('aria-invalid')).toBe('true');
    expect(input().getAttribute('aria-describedby')).toBe(
      screen.getByRole('alert').id
    );
  });
});
