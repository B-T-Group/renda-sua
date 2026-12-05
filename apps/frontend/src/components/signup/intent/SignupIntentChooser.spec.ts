import { SIGNUP_INTENT_COMPACT_MQ } from './SignupIntentChooser';

describe('SignupIntentChooser compact breakpoint', () => {
  it('targets short, narrow phones and leaves 390×844 comfortable', () => {
    expect(SIGNUP_INTENT_COMPACT_MQ).toContain('max-height: 700px');
    expect(SIGNUP_INTENT_COMPACT_MQ).toContain('max-width: 600px');
  });
});
