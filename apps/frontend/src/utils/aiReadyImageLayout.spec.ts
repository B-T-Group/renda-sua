import { AI_READY_PHOTO_ASPECT, aiReadyImageAreaHeight } from './aiReadyImageLayout';

describe('aiReadyImageAreaHeight', () => {
  it('sizes a 4:3 photo to the card width when under the 70vh cap', () => {
    expect(
      aiReadyImageAreaHeight({
        cardWidth: 400,
        aspect: AI_READY_PHOTO_ASPECT,
        viewportHeight: 900,
      })
    ).toBe(300);
  });

  it('gives a wide photo a short area so it is not cropped in a banner', () => {
    expect(
      aiReadyImageAreaHeight({
        cardWidth: 400,
        aspect: 2.5,
        viewportHeight: 900,
      })
    ).toBe(160);
  });

  it('caps a tall photo at 70% of the viewport', () => {
    expect(
      aiReadyImageAreaHeight({
        cardWidth: 400,
        aspect: 9 / 16,
        viewportHeight: 900,
      })
    ).toBe(630);
  });
});
