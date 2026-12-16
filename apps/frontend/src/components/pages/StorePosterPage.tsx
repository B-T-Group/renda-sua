import PrintOutlined from '@mui/icons-material/PrintOutlined';
import { Alert, Box, Button, CircularProgress, Stack, Typography } from '@mui/material';
import { QRCodeSVG } from 'qrcode.react';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import rendasuaLogo from '../../assets/rendasua.svg';
import { useSessionAuth } from '../../contexts/SessionAuthContext';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import { useCatalogStore } from '../../hooks/useCatalogStores';
import { storeLinkFor } from '../../utils/storeQr';
import SEOHead from '../seo/SEOHead';

const GOLD = '#F5B91E';
const PRIMARY = '#0A4FB5';

/**
 * Printable A4 poster for one store location: "Scan to order from <store>" with
 * the store QR. On screen it shows a Print button; when printing, only the
 * poster is printed (see the print CSS below), one A4 page.
 */
const StorePosterPage: React.FC = () => {
  const { t } = useTranslation();
  const { locationId = '' } = useParams<{ locationId: string }>();
  const { isAuthenticated } = useSessionAuth();
  const { profile } = useUserProfileContext();
  const ownerPreview = isAuthenticated && Boolean(profile?.business?.id);
  const { store, loading, error } = useCatalogStore(locationId, { owner_preview: ownerPreview });

  const link = storeLinkFor(window.location.origin, store?.business_location_id ?? locationId);
  const steps = [
    t('storePoster.step1', 'Scan the code'),
    t('storePoster.step2', 'Pick what you want'),
    t('storePoster.step3', 'Get it delivered or collect it'),
  ];

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
        <CircularProgress />
      </Box>
    );
  }
  if (error || !store) {
    return (
      <Alert severity="error" sx={{ maxWidth: 560, mx: 'auto', my: 4 }}>
        {t('storePoster.notFound', 'We couldn’t find this store.')}
      </Alert>
    );
  }

  return (
    <>
      <SEOHead title={t('storePoster.pageTitle', 'Store poster')} noindex />
      <style>{`
        @page { size: A4; margin: 0; }
        @media print {
          body * { visibility: hidden !important; }
          #store-poster, #store-poster * { visibility: visible !important; }
          #store-poster { position: fixed; left: 0; top: 0; width: 210mm; height: 297mm; box-shadow: none !important; margin: 0 !important; }
          .store-poster-toolbar { display: none !important; }
          html, body { background: #fff !important; }
          #store-poster { height: 297mm !important; min-height: 0 !important; }
          #store-poster .store-poster-footer { position: absolute !important; margin-top: 0 !important; }
        }
      `}</style>
      <Stack
        className="store-poster-toolbar"
        direction={{ xs: 'column', sm: 'row' }}
        spacing={2}
        alignItems="center"
        justifyContent="center"
        sx={{ mb: 3 }}
      >
        <Typography variant="body2" color="text.secondary">
          {t('storePoster.printHint', 'Prints on one A4 or Letter page. You can also save it as a PDF.')}
        </Typography>
        <Button variant="contained" startIcon={<PrintOutlined />} onClick={() => window.print()} data-testid="store-poster-print">
          {t('storePoster.print', 'Print or save as PDF')}
        </Button>
      </Stack>
      <Box
        id="store-poster"
        data-testid="store-poster"
        sx={{
          width: '210mm',
          // A4 on desktop and in print. On narrow screens the fixed mm/pt sizes
          // no longer fit, so let the poster grow instead of hiding the steps
          // under the footer.
          height: { xs: 'auto', sm: '297mm' },
          minHeight: '297mm',
          maxWidth: '100%',
          mx: 'auto',
          bgcolor: '#fff',
          color: '#0F172A',
          position: 'relative',
          overflow: 'hidden',
          boxShadow: '0 6px 24px rgba(15,23,42,.18)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          WebkitPrintColorAdjust: 'exact',
          printColorAdjust: 'exact',
        }}
      >
        <Box sx={{ height: '4mm', width: '100%', bgcolor: GOLD }} />
        <Box component="img" src={rendasuaLogo} alt="Rendasua" sx={{ height: '30mm', mt: '9mm' }} />
        <Typography variant="h5" component="p" sx={{ mt: '5mm', color: '#475569', fontWeight: 600 }}>
          {t('storePoster.scanTo', 'Scan to order from')}
        </Typography>
        <Typography
          variant="h2"
          component="h1"
          sx={{ color: PRIMARY, fontWeight: 800, px: '18mm', lineHeight: 1.1, fontSize: store.name.length > 22 ? '36pt' : '46pt' }}
        >
          {store.name}
        </Typography>
        <Box
          sx={{
            mt: '7mm',
            p: '7mm',
            border: '1.6mm solid',
            borderColor: PRIMARY,
            borderRadius: '8mm',
            boxShadow: '0 0 0 2.6mm #FBEFD0',
            lineHeight: 0,
          }}
        >
          <QRCodeSVG value={link} size={360} level="M" fgColor="#0F172A" style={{ width: '92mm', height: '92mm' }} data-testid="store-poster-qr" />
        </Box>
        <Typography sx={{ mt: '7mm', fontSize: '14pt', color: '#334155', fontWeight: 500, px: '14mm' }}>
          {t('storePoster.how', 'Open your phone’s camera and point it at the code.')}
        </Typography>
        <Stack
          direction="row"
          spacing={3}
          data-testid="store-poster-steps"
          sx={{ mt: '6mm', mb: { xs: 3, sm: '6mm' }, px: '16mm', width: '100%' }}
        >
          {steps.map((s, i) => (
            <Box key={s} sx={{ flex: 1 }}>
              <Box
                sx={{
                  width: '11mm', height: '11mm', borderRadius: '50%', bgcolor: GOLD, color: '#1B1300',
                  fontWeight: 800, fontSize: '15pt', display: 'flex', alignItems: 'center', justifyContent: 'center', mx: 'auto', mb: '2.5mm',
                }}
              >
                {i + 1}
              </Box>
              <Typography sx={{ fontSize: '12.5pt', fontWeight: 600, lineHeight: 1.3 }}>{s}</Typography>
            </Box>
          ))}
        </Stack>
        <Box
          className="store-poster-footer"
          data-testid="store-poster-footer"
          sx={{
            position: { xs: 'static', sm: 'absolute' },
            mt: { xs: 'auto', sm: 0 },
            alignSelf: 'stretch',
            left: 0,
            right: 0,
            bottom: 0,
            bgcolor: PRIMARY,
            color: '#fff',
            py: '7mm',
            px: '10mm',
          }}
        >
          <Typography variant="h6" component="p" sx={{ fontWeight: 700, color: '#fff' }}>
            {t('storePoster.getApp', 'Get the Rendasua app')}
          </Typography>
          <Typography sx={{ fontSize: '11pt', mt: '1.5mm', color: '#fff' }}>
            {t('storePoster.noApp', 'No app yet? The code takes you to our store page.')}
          </Typography>
          <Typography sx={{ fontSize: '10pt', mt: '1mm', color: 'rgba(255,255,255,0.85)', wordBreak: 'break-all' }}>
            {link.replace(/^https?:\/\//, '')}
          </Typography>
        </Box>
      </Box>
    </>
  );
};

export default StorePosterPage;
