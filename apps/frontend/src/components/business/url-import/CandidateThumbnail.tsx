import { ImageOutlined as ImagePlaceholderIcon } from '@mui/icons-material';
import { Box, Skeleton } from '@mui/material';
import React, { useEffect, useState } from 'react';
import { useApiClient } from '../../../hooks/useApiClient';
import { fetchUrlImportPreviewBlobUrl } from '../../../services/urlImportApi';

export interface CandidateThumbnailProps {
  previewPath: string | null;
  alt: string;
  businessId?: string;
  size?: number;
}

/**
 * Fetches an authenticated, server-proxied preview thumbnail and revokes its
 * object URL cleanly on unmount or path change. Never hotlinks external URLs.
 */
const CandidateThumbnail: React.FC<CandidateThumbnailProps> = ({
  previewPath,
  alt,
  businessId,
  size = 56,
}) => {
  const apiClient = useApiClient();
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(previewPath));
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!previewPath) {
      setBlobUrl(null);
      setLoading(false);
      setFailed(false);
      return;
    }

    const controller = new AbortController();
    let activeUrl: string | null = null;
    let cancelled = false;

    setLoading(true);
    setFailed(false);

    fetchUrlImportPreviewBlobUrl(
      apiClient,
      previewPath,
      businessId,
      controller.signal
    )
      .then((url) => {
        if (cancelled) {
          URL.revokeObjectURL(url);
          return;
        }
        activeUrl = url;
        setBlobUrl(url);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setBlobUrl(null);
          setFailed(true);
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
      controller.abort();
      if (activeUrl) {
        URL.revokeObjectURL(activeUrl);
      }
    };
  }, [apiClient, businessId, previewPath]);

  const boxSx = {
    width: size,
    height: size,
    borderRadius: 1.5,
    overflow: 'hidden',
    flexShrink: 0,
    bgcolor: 'action.hover',
    border: 1,
    borderColor: 'divider',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  } as const;

  if (loading) {
    return (
      <Skeleton
        variant="rounded"
        width={size}
        height={size}
        sx={{ borderRadius: 1.5, flexShrink: 0 }}
      />
    );
  }

  if (!blobUrl || failed) {
    return (
      <Box sx={boxSx} aria-hidden>
        <ImagePlaceholderIcon
          sx={{ fontSize: Math.round(size * 0.45), color: 'text.disabled' }}
        />
      </Box>
    );
  }

  return (
    <Box sx={boxSx}>
      <Box
        component="img"
        src={blobUrl}
        alt={alt}
        sx={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          display: 'block',
        }}
      />
    </Box>
  );
};

export default CandidateThumbnail;
