/**
 * Layout for the dashboard "ready for you" photo (and reel thumbnail):
 * the image is shown uncropped at the card's full width, height following
 * the photo's aspect ratio, capped at a share of the viewport height.
 */

/** Width divided by height. Typical product photo. */
export const AI_READY_PHOTO_ASPECT = 4 / 3;

/** Width divided by height. Typical vertical reel frame. */
export const AI_READY_REEL_ASPECT = 9 / 16;

/** Tall photos stop growing at this share of the window height. */
export const AI_READY_IMAGE_MAX_VH = 0.7;

export function aiReadyMaxImageHeight(
  viewportHeight: number,
  maxVh: number = AI_READY_IMAGE_MAX_VH
): number {
  if (!(viewportHeight > 0)) return 1;
  return Math.max(1, Math.round(viewportHeight * maxVh));
}

/**
 * Height of the image area for one card. The photo is then drawn with
 * `contain`, so a capped tall image stays uncropped (letterboxed).
 */
export function aiReadyImageAreaHeight(params: {
  cardWidth: number;
  /** Width / height of the image. */
  aspect: number;
  viewportHeight: number;
  maxVh?: number;
}): number {
  const maxHeight = aiReadyMaxImageHeight(params.viewportHeight, params.maxVh);
  const { cardWidth, aspect } = params;
  if (!(cardWidth > 0) || !(aspect > 0)) {
    return Math.min(maxHeight, 200);
  }
  return Math.max(1, Math.min(maxHeight, Math.round(cardWidth / aspect)));
}

/** Keep the "Before" inset readable without eating most of a short photo. */
export function aiReadyBeforeInsetSize(imageAreaHeight: number): number {
  if (!(imageAreaHeight > 0)) return 48;
  return Math.max(48, Math.min(64, Math.round(imageAreaHeight * 0.22)));
}

/** Where `resizeMode="contain"` draws the photo inside the image area. */
export function containedImageRect(params: {
  wrapWidth: number;
  wrapHeight: number;
  aspect: number;
}): { x: number; y: number; width: number; height: number } {
  const { wrapWidth, wrapHeight, aspect } = params;
  if (!(wrapWidth > 0) || !(wrapHeight > 0) || !(aspect > 0)) {
    return { x: 0, y: 0, width: Math.max(0, wrapWidth), height: Math.max(0, wrapHeight) };
  }
  const wrapAspect = wrapWidth / wrapHeight;
  if (aspect >= wrapAspect) {
    const height = wrapWidth / aspect;
    return { x: 0, y: (wrapHeight - height) / 2, width: wrapWidth, height };
  }
  const width = wrapHeight * aspect;
  return { x: (wrapWidth - width) / 2, y: 0, width, height: wrapHeight };
}
