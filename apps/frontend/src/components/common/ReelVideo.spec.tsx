import {
  act,
  cleanup,
  fireEvent,
  render,
  waitFor,
} from '@testing-library/react';
import React from 'react';
import { isHlsUrl, ReelVideo } from './ReelVideo';

interface MockHls {
  config: unknown;
  loadSource: jest.Mock;
  attachMedia: jest.Mock;
  destroy: jest.Mock;
  on: jest.Mock;
  listeners: Record<string, () => void>;
}

const mockInstances: MockHls[] = [];
const mockIsSupported = jest.fn(() => true);
const mockLoadModule = jest.fn();

jest.mock('hls.js', () => {
  mockLoadModule();
  class MockHls {
    static Events = { MANIFEST_PARSED: 'hlsManifestParsed' };
    static isSupported = () => mockIsSupported();
    config: unknown;
    loadSource = jest.fn();
    attachMedia = jest.fn();
    destroy = jest.fn();
    listeners: Record<string, () => void> = {};
    on = jest.fn((event: string, cb: () => void) => {
      this.listeners[event] = cb;
    });
    constructor(config: unknown) {
      this.config = config;
      mockInstances.push(this);
    }
  }
  return {
    __esModule: true,
    default: MockHls,
  };
});

const MP4 = 'https://cdn.example/reel.mp4';
const HLS = 'https://stream.mux.com/abc.m3u8?max_resolution=720p';
const HLS2 = 'https://stream.mux.com/def.m3u8?max_resolution=720p';

describe('isHlsUrl', () => {
  it.each([
    [HLS, true],
    ['https://stream.mux.com/abc.m3u8', true],
    ['https://stream.mux.com/abc.M3U8#t=1', true],
    [MP4, false],
    ['https://cdn.example/reel.mp4?next=abc.m3u8', false],
    ['blob:https://localhost/123', false],
    ['', false],
    ['not a url', false],
  ])('%s -> %s', (url, expected) => {
    expect(isHlsUrl(url)).toBe(expected);
  });
});

describe('ReelVideo', () => {
  let canPlayType: jest.SpyInstance;
  let play: jest.SpyInstance;

  beforeEach(() => {
    mockInstances.length = 0;
    mockLoadModule.mockClear();
    mockIsSupported.mockReset().mockReturnValue(true);
    canPlayType = jest
      .spyOn(HTMLMediaElement.prototype, 'canPlayType')
      .mockReturnValue('');
    play = jest
      .spyOn(HTMLMediaElement.prototype, 'play')
      .mockResolvedValue(undefined);
    jest
      .spyOn(HTMLMediaElement.prototype, 'load')
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    cleanup();
    jest.restoreAllMocks();
  });

  const getVideo = (container: HTMLElement) => {
    const video = container.querySelector('video');
    if (!video) throw new Error('video not rendered');
    return video;
  };

  it('renders legacy MP4 natively without loading hls.js and preserves props', async () => {
    const onEnded = jest.fn();
    const { container } = render(
      <ReelVideo
        src={MP4}
        poster="https://cdn.example/poster.jpg"
        controls
        autoPlay
        muted
        loop
        playsInline
        aria-label="Soap bar"
        onEnded={onEnded}
        sx={{ width: '100%' }}
      />
    );
    const video = getVideo(container);
    expect(video.getAttribute('src')).toBe(MP4);
    expect(video.getAttribute('poster')).toBe('https://cdn.example/poster.jpg');
    expect(video.controls).toBe(true);
    expect(video.autoplay).toBe(true);
    expect(video.muted).toBe(true);
    expect(video.loop).toBe(true);
    expect(video.getAttribute('playsinline')).not.toBeNull();
    expect(video.getAttribute('aria-label')).toBe('Soap bar');
    fireEvent.ended(video, {});
    expect(onEnded).toHaveBeenCalledTimes(1);
    await act(async () => undefined);
    expect(mockLoadModule).not.toHaveBeenCalled();
    expect(mockInstances).toHaveLength(0);
  });

  it('prefers hls.js for HLS URLs with query parameters and destroys it on unmount', async () => {
    canPlayType.mockReturnValue('maybe');
    const { container, unmount } = render(
      <ReelVideo src={HLS} autoPlay controls />
    );
    await waitFor(() => expect(mockInstances).toHaveLength(1));
    const video = getVideo(container);
    const hls = mockInstances[0];
    expect(hls.config).toEqual({ maxBufferLength: 10, maxMaxBufferLength: 15 });
    expect(hls.loadSource).toHaveBeenCalledWith(HLS);
    expect(hls.attachMedia).toHaveBeenCalledWith(video);
    expect(video.getAttribute('src')).toBeNull();
    expect(canPlayType).not.toHaveBeenCalled();

    act(() => hls.listeners['hlsManifestParsed']());
    expect(play).toHaveBeenCalledTimes(1);

    unmount();
    expect(hls.destroy).toHaveBeenCalledTimes(1);
  });

  it('falls back to native HLS when hls.js is not supported', async () => {
    mockIsSupported.mockReturnValue(false);
    canPlayType.mockImplementation((type: string) =>
      type === 'application/vnd.apple.mpegurl' ? 'maybe' : ''
    );
    const { container, unmount } = render(<ReelVideo src={HLS} controls />);
    const video = getVideo(container);
    await waitFor(() => expect(video.getAttribute('src')).toBe(HLS));
    expect(mockInstances).toHaveLength(0);
    unmount();
    expect(video.getAttribute('src')).toBeNull();
  });

  it('does not autoplay when autoPlay is not set', async () => {
    render(<ReelVideo src={HLS} controls />);
    await waitFor(() => expect(mockInstances).toHaveLength(1));
    act(() => mockInstances[0].listeners['hlsManifestParsed']());
    expect(play).not.toHaveBeenCalled();
  });

  it('destroys the previous player when the source changes', async () => {
    const { container, rerender } = render(<ReelVideo src={HLS} />);
    await waitFor(() => expect(mockInstances).toHaveLength(1));

    rerender(<ReelVideo src={HLS2} />);
    await waitFor(() => expect(mockInstances).toHaveLength(2));
    expect(mockInstances[0].destroy).toHaveBeenCalledTimes(1);
    expect(mockInstances[1].loadSource).toHaveBeenCalledWith(HLS2);
    expect(mockInstances[1].attachMedia).toHaveBeenCalledWith(
      getVideo(container)
    );

    rerender(<ReelVideo src={MP4} />);
    expect(mockInstances[1].destroy).toHaveBeenCalledTimes(1);
    expect(getVideo(container).getAttribute('src')).toBe(MP4);
  });

  it('does not attach a player if unmounted before hls.js finishes loading', async () => {
    const { unmount } = render(<ReelVideo src={HLS} />);
    unmount();
    await act(async () => {
      await import('hls.js');
      await Promise.resolve();
    });
    expect(mockInstances).toHaveLength(0);
  });
});
