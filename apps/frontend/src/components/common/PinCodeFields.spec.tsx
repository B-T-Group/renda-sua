import { fireEvent, render, screen } from '@testing-library/react';
import React, { useState } from 'react';
import { PinCodeFields } from './PinCodeFields';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_k: string, d?: string, o?: Record<string, unknown>) =>
      String(d ?? _k).replace('{{n}}', String(o?.n ?? '')),
  }),
}));

function Harness({ onChange }: { onChange: (v: string) => void }) {
  const [v, setV] = useState('');
  return (
    <PinCodeFields
      value={v}
      length={4}
      autoCompleteOneTimeCode
      onChange={(next) => {
        setV(next);
        onChange(next);
      }}
    />
  );
}

describe('PinCodeFields', () => {
  it('fills every box when the OS autofills the whole code into the first box', () => {
    const onChange = jest.fn();
    render(<Harness onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Digit 1'), { target: { value: '4821' } });
    expect(onChange).toHaveBeenLastCalledWith('4821');
    expect((screen.getByLabelText('Digit 4') as HTMLInputElement).value).toBe('1');
  });

  it('first box allows the full code length so autofill is not truncated', () => {
    render(<Harness onChange={jest.fn()} />);
    expect(screen.getByLabelText('Digit 1').getAttribute('maxlength')).toBe('4');
    expect(screen.getByLabelText('Digit 1').getAttribute('autocomplete')).toBe('one-time-code');
  });

  it('typing one digit at a time still works', () => {
    const onChange = jest.fn();
    render(<Harness onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Digit 1'), { target: { value: '4' } });
    fireEvent.change(screen.getByLabelText('Digit 2'), { target: { value: '8' } });
    expect(onChange).toHaveBeenLastCalledWith('48');
  });

  it('accepts a pasted code', () => {
    const onChange = jest.fn();
    render(<Harness onChange={onChange} />);
    fireEvent.paste(screen.getByLabelText('Digit 2'), {
      clipboardData: { getData: () => ' 12-34 ' },
    });
    expect(onChange).toHaveBeenLastCalledWith('1234');
  });
});
