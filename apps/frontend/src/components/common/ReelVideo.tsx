import { Box, type SxProps, type Theme } from '@mui/material';
import type HlsType from 'hls.js';
import React from 'react';

export function isHlsUrl(url: string): boolean {
  try {
    return new URL(url).pathname.toLowerCase().endsWith('.m3u8');
  } catch {
    return false;
  }
}

export interface ReelVideoProps
  extends Omit<React.VideoHTMLAttributes<HTMLVideoElement>, 'src'> {
  src: string;
  sx?: SxProps<Theme>;
}

/** Plays legacy MP4 reels natively and lazy-loads hls.js only for HLS reels. */
export function ReelVideo({ src, ...props }: ReelVideoProps) {
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const hlsSource = isHlsUrl(src);
  const autoPlayRef = React.useRef(props.autoPlay);
  autoPlayRef.current = props.autoPlay;

  React.useEffect(() => {
    const video = videoRef.current;
    if (!hlsSource || !video) return;

    let cancelled = false;
    let hls: HlsType | null = null;
    let nativeFallback = false;

    const playNatively = () => {
      if (video.canPlayType('application/vnd.apple.mpegurl')) {
        nativeFallback = true;
        video.src = src;
      }
    };

    void import('hls.js')
      .then(({ default: Hls }) => {
        if (cancelled) return;
        if (Hls.isSupported()) {
          hls = new Hls({
            maxBufferLength: 10,
            maxMaxBufferLength: 15,
          });
          hls.on(Hls.Events.MANIFEST_PARSED, () => {
            if (cancelled || !autoPlayRef.current) return;
            const playing = video.play?.();
            if (playing) void playing.catch(() => undefined);
          });
          hls.loadSource(src);
          hls.attachMedia(video);
        } else {
          playNatively();
        }
      })
      .catch(() => {
        if (cancelled) return;
        if (hls) {
          hls.destroy();
          hls = null;
        }
        playNatively();
      });

    return () => {
      cancelled = true;
      if (hls) {
        hls.destroy();
        hls = null;
      }
      if (nativeFallback) {
        video.removeAttribute('src');
        video.load();
      }
    };
  }, [src, hlsSource]);

  return (
    <Box
      {...props}
      key={src}
      component="video"
      ref={videoRef}
      src={hlsSource ? undefined : src}
    />
  );
}
