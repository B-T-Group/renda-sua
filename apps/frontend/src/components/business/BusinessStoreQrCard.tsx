import ContentCopyOutlined from '@mui/icons-material/ContentCopyOutlined';
import DownloadOutlined from '@mui/icons-material/DownloadOutlined';
import PrintOutlined from '@mui/icons-material/PrintOutlined';
import QrCode2Outlined from '@mui/icons-material/QrCode2Outlined';
import WhatsApp from '@mui/icons-material/WhatsApp';
import {
  Box,
  Button,
  MenuItem,
  Paper,
  Skeleton,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { QRCodeCanvas, QRCodeSVG } from 'qrcode.react';
import React, { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useBusinessLocations } from '../../hooks/useBusinessLocations';
import {
  qrLocations,
  storeLinkFor,
  storePosterPath,
  storeQrFileName,
  whatsappShareUrl,
} from '../../utils/storeQr';

interface BusinessStoreQrCardProps {
  businessId: string;
}

/** Size of the downloaded PNG, big enough to print sharply on a poster. */
const DOWNLOAD_PX = 1024;

/**
 * "Your store QR code": one QR per active location. The code is the public store
 * link, so it opens the app when installed and the web store page otherwise.
 */
export const BusinessStoreQrCard: React.FC<BusinessStoreQrCardProps> = ({ businessId }) => {
  const { t } = useTranslation();
  const { locations, loading } = useBusinessLocations(businessId);
  const rows = useMemo(() => qrLocations(locations), [locations]);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const downloadRef = useRef<HTMLDivElement>(null);

  const location = rows.find((l) => l.id === pickedId) ?? rows[0];
  if (!loading && !location) return null;

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://app.rendasua.com';
  const link = location ? storeLinkFor(origin, location.id) : '';
  const name = location?.name ?? '';

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard blocked: the link stays visible and selectable.
    }
  };

  const shareWhatsApp = () => {
    const text = t('stores.shareMessage', 'Check out {{name}} on Rendasua: {{url}}', { name, url: link });
    window.open(whatsappShareUrl(text), '_blank', 'noopener,noreferrer');
  };

  const download = () => {
    const canvas = downloadRef.current?.querySelector('canvas');
    if (!canvas) return;
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = storeQrFileName(name);
    a.click();
  };

  const openPoster = () => {
    if (!location) return;
    window.open(storePosterPath(location.id), '_blank', 'noopener,noreferrer');
  };

  return (
    <Paper
      variant="outlined"
      data-testid="home-store-qr"
      sx={{ p: 2.5, mb: 2, borderRadius: 2 }}
    >
      <Stack direction="row" spacing={1} alignItems="center">
        <QrCode2Outlined color="primary" />
        <Typography variant="h6" component="h2" fontWeight={700}>
          {t('business.storeQr.title', 'Your store QR code')}
        </Typography>
      </Stack>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
        {t('business.storeQr.subtitle', 'Customers scan it to open your store in Rendasua.')}
      </Typography>

      {loading || !location ? (
        <Skeleton variant="rounded" height={176} sx={{ mt: 2 }} />
      ) : (
        <>
          {rows.length > 1 ? (
            <TextField
              select
              size="small"
              fullWidth
              label={t('business.storeQr.location', 'Location')}
              value={location.id}
              onChange={(e) => setPickedId(e.target.value)}
              sx={{ mt: 2 }}
              inputProps={{ 'data-testid': 'store-qr-location' }}
            >
              {rows.map((l) => (
                <MenuItem key={l.id} value={l.id}>
                  {l.name}
                </MenuItem>
              ))}
            </TextField>
          ) : null}

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2.5} sx={{ mt: 2 }} alignItems={{ xs: 'center', sm: 'flex-start' }}>
            <Box
              sx={{ p: 1.5, border: 1, borderColor: 'divider', borderRadius: 2, bgcolor: '#fff', lineHeight: 0, flex: 'none' }}
            >
              <QRCodeSVG
                value={link}
                size={152}
                level="M"
                fgColor="#0F172A"
                title={t('business.storeQr.qrAlt', 'QR code for {{name}}', { name })}
                data-testid="store-qr-svg"
              />
            </Box>
            <Box sx={{ flex: 1, minWidth: 0, width: '100%' }}>
              <Typography variant="caption" color="text.secondary">
                {t('business.storeQr.linkLabel', 'Store link')}
              </Typography>
              <Stack direction="row" spacing={1} sx={{ mt: 0.5 }}>
                <TextField
                  size="small"
                  fullWidth
                  value={link}
                  inputProps={{ readOnly: true, 'aria-label': t('business.storeQr.linkLabel', 'Store link') }}
                  onFocus={(e) => e.target.select()}
                />
                <Button
                  variant="outlined"
                  startIcon={<ContentCopyOutlined />}
                  onClick={() => void copy()}
                  sx={{ flex: 'none' }}
                  data-testid="store-qr-copy"
                >
                  {copied ? t('business.storeQr.copied', 'Copied') : t('business.storeQr.copy', 'Copy')}
                </Button>
              </Stack>
              <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1 }}>
                {t('business.storeQr.opens', 'Opens in the Rendasua app, or on the web if the app isn’t installed.')}
              </Typography>
            </Box>
          </Stack>

          <Stack spacing={1} sx={{ mt: 2 }}>
            <Button variant="contained" startIcon={<WhatsApp />} onClick={shareWhatsApp} data-testid="store-qr-whatsapp">
              {t('business.storeQr.whatsapp', 'Share on WhatsApp')}
            </Button>
            <Stack direction="row" spacing={1}>
              <Button fullWidth variant="outlined" startIcon={<DownloadOutlined />} onClick={download} data-testid="store-qr-download">
                {t('business.storeQr.download', 'Download QR code (PNG)')}
              </Button>
              <Button fullWidth variant="outlined" startIcon={<PrintOutlined />} onClick={openPoster} data-testid="store-qr-poster">
                {t('business.storeQr.poster', 'Print poster')}
              </Button>
            </Stack>
          </Stack>
          <Typography variant="caption" component="p" sx={{ mt: 1.5, color: '#7A5200' }}>
            {t('business.storeQr.tip', 'Put it on your counter, your door or your WhatsApp Status.')}
          </Typography>

          {/* Large off-screen canvas used only for the PNG download. */}
          <Box ref={downloadRef} aria-hidden sx={{ position: 'absolute', left: -10000, top: 0, width: 0, height: 0, overflow: 'hidden' }}>
            <QRCodeCanvas value={link} size={DOWNLOAD_PX} level="M" marginSize={4} fgColor="#0F172A" bgColor="#FFFFFF" />
          </Box>
        </>
      )}
    </Paper>
  );
};

export default BusinessStoreQrCard;
