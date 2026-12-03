/**
 * Layout for the dashboard "ready for you" photo: uncropped at the card's
 * full width, height following the photo's aspect ratio, capped at 70vh.
 */

/** Width divided by height. Typical product photo, used until the image loads. */
export const AI_READY_PHOTO_ASPECT = 4 / 3;

/** Tall photos stop growing at this share of the viewport height. */
export const AI_READY_IMAGE_MAX_VH = 0.7;

export function aiReadyImageAreaHeight(params: {
  cardWidth: number;
  /** Width / height of the image. */
  aspect: number;
  viewportHeight: number;
  maxVh?: number;
}): number {
  const maxVh = params.maxVh ?? AI_READY_IMAGE_MAX_VH;
  const maxHeight = Math.max(1, Math.round(params.viewportHeight * maxVh));
  const { cardWidth, aspect } = params;
  if (!(cardWidth > 0) || !(aspect > 0)) {
    return Math.min(maxHeight, 200);
  }
  return Math.max(1, Math.min(maxHeight, Math.round(cardWidth / aspect)));
}

export function aiReadyBeforeInsetSize(imageAreaHeight: number): number {
  if (!(imageAreaHeight > 0)) return 48;
  return Math.max(48, Math.min(64, Math.round(imageAreaHeight * 0.22)));
}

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
