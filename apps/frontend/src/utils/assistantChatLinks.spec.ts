import {
  autolinkPlainText,
  getAssistantLinkLabel,
  isExternalAssistantUrl,
  splitTrailingUrlPunctuation,
} from './assistantChatLinks';

const t = (key: string, fallback: string) => fallback;

describe('assistantChatLinks', () => {
  it('strips trailing punctuation from bare URLs', () => {
    expect(splitTrailingUrlPunctuation('https://www.rendasua.com/for-business.')).toEqual({
      href: 'https://www.rendasua.com/for-business',
      extra: '.',
    });
  });

  it('autolinks multiple bare URLs and keeps surrounding text', () => {
    const parts = autolinkPlainText(
      'See https://www.rendasua.com/for-business and https://www.rendasua.com/become-a-delivery-agent today.'
    );
    expect(parts).toEqual([
      { type: 'text', text: 'See ' },
      {
        type: 'link',
        text: 'https://www.rendasua.com/for-business',
        url: 'https://www.rendasua.com/for-business',
      },
      { type: 'text', text: ' and ' },
      {
        type: 'link',
        text: 'https://www.rendasua.com/become-a-delivery-agent',
        url: 'https://www.rendasua.com/become-a-delivery-agent',
      },
      { type: 'text', text: ' today.' },
    ]);
  });

  it('labels known landing pages from path', () => {
    expect(
      getAssistantLinkLabel(
        'https://www.rendasua.com/for-business',
        'https://www.rendasua.com/for-business',
        t
      )
    ).toBe('For business');
    expect(
      getAssistantLinkLabel(
        'https://www.rendasua.com/become-a-delivery-agent',
        'https://www.rendasua.com/become-a-delivery-agent',
        t
      )
    ).toBe('Become a delivery agent');
  });

  it('keeps custom markdown labels', () => {
    expect(
      getAssistantLinkLabel('/items/abc', 'View item', t)
    ).toBe('View item');
  });

  it('marks store hosts as external and rendasua as internal', () => {
    expect(isExternalAssistantUrl('https://apps.apple.com/app/id1')).toBe(true);
    expect(isExternalAssistantUrl('https://www.rendasua.com/for-business')).toBe(
      false
    );
    expect(isExternalAssistantUrl('/for-business')).toBe(false);
  });
});
