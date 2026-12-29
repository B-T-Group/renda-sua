import { detailGalleryImageUrls } from './orderedItemImages';

describe('detailGalleryImageUrls', () => {
  it('shows the original photo in large views and keeps the thumbnail for small strips', () => {
    expect(
      detailGalleryImageUrls({
        image_url: 'https://cdn/original.jpg',
        display_url: 'https://cdn/thumb-400.webp',
      })
    ).toEqual({
      image_url: 'https://cdn/original.jpg',
      thumbnail_url: 'https://cdn/thumb-400.webp',
    });
  });

  it('falls back to the original when no thumbnail exists', () => {
    expect(detailGalleryImageUrls({ image_url: 'https://cdn/original.jpg' })).toEqual({
      image_url: 'https://cdn/original.jpg',
      thumbnail_url: 'https://cdn/original.jpg',
    });
  });

  it('falls back to the thumbnail when the original is missing', () => {
    expect(detailGalleryImageUrls({ image_url: ' ', display_url: 'https://cdn/thumb-400.webp' })).toEqual({
      image_url: 'https://cdn/thumb-400.webp',
      thumbnail_url: 'https://cdn/thumb-400.webp',
    });
  });
});
