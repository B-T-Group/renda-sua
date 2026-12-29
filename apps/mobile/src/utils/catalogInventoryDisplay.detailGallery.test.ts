import { describe, expect, it } from 'vitest';
import { toDetailGalleryImage } from './catalogInventoryDisplay';

describe('toDetailGalleryImage', () => {
  it('shows the original photo in large views and keeps the thumbnail for small strips', () => {
    expect(
      toDetailGalleryImage({
        id: 'a',
        image_url: 'https://cdn/original.jpg',
        display_url: 'https://cdn/thumb-400.webp',
      })
    ).toEqual({
      id: 'a',
      image_url: 'https://cdn/original.jpg',
      thumbnail_url: 'https://cdn/thumb-400.webp',
    });
  });

  it('falls back to the original when no thumbnail exists', () => {
    expect(toDetailGalleryImage({ id: 'b', image_url: 'https://cdn/original.jpg', display_url: null })).toEqual({
      id: 'b',
      image_url: 'https://cdn/original.jpg',
      thumbnail_url: 'https://cdn/original.jpg',
    });
  });

  it('falls back to the thumbnail when the original is missing', () => {
    expect(toDetailGalleryImage({ id: 'c', image_url: '', display_url: ' https://cdn/thumb-400.webp ' })).toEqual({
      id: 'c',
      image_url: 'https://cdn/thumb-400.webp',
      thumbnail_url: 'https://cdn/thumb-400.webp',
    });
  });
});
