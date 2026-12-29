import PrintOutlined from '@mui/icons-material/PrintOutlined';
import { Alert, Box, Button, CircularProgress, Stack, TextField, Typography } from '@mui/material';
import { QRCodeSVG } from 'qrcode.react';
import React, { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams, useSearchParams } from 'react-router-dom';
import rendasuaLogo from '../../assets/rendasua.svg';
import { useSessionAuth } from '../../contexts/SessionAuthContext';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import { useCatalogStore } from '../../hooks/useCatalogStores';
import {
  STORE_POSTER_LABEL_MAX,
  limitStorePosterLabel,
  normalizeStorePosterLabel,
  storeLinkFor,
} from '../../utils/storeQr';
import SEOHead from '../seo/SEOHead';

const GOLD = '#F5B91E';
const PRIMARY = '#0A4FB5';
const POSTER_WIDTH_PX = 4 * 96;
const MAX_PREVIEW_WIDTH_PX = 520;

/** Shrinks unusually wide 15-character labels so they stay on one centered line. */
const PosterLabel: React.FC<{ label: string }> = ({ label }) => {
  const ref = useRef<HTMLParagraphElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let active = true;
    const fit = () => {
      if (!active) return;
      el.style.fontSize = '24pt';
      const available = el.parentElement?.clientWidth ?? 0;
      const range = document.createRange();
      range.selectNodeContents(el);
      // offsetWidth is unaffected by the preview's scale transform.
      const text = el.firstChild;
      if (!text || !available) return;
      const outer = el.getBoundingClientRect();
      const renderedScale = outer.width && el.offsetWidth ? outer.width / el.offsetWidth : 1;
      const measured = range.getBoundingClientRect().width / renderedScale;
      if (measured > available) {
        el.style.fontSize = `${Math.max(8, Math.floor(((24 * available) / measured) * 10) / 10)}pt`;
      }
    };
    fit();
    void document.fonts?.ready.then(fit);
    return () => {
      active = false;
    };
  }, [label]);

  return (
    <Box sx={{ width: '100%', boxSizing: 'border-box', flexShrink: 0 }} className="store-poster-label-wrap">
      <Box sx={{ width: '100%', textAlign: 'center' }}>
        <Typography
          ref={ref}
          data-testid="store-poster-label"
          sx={{
            display: 'inline-block',
            fontFamily: 'inherit',
            fontSize: '24pt',
            fontWeight: 800,
            lineHeight: 1.15,
            letterSpacing: 0,
            color: '#0F172A',
            textAlign: 'center',
            whiteSpace: 'nowrap',
            m: 0,
          }}
        >
          {label}
        </Typography>
      </Box>
    </Box>
  );
};

/**
 * Printable 4×6 inch poster for one store location: "Scan to order from <store>"
 * with the store QR. The preview scales to the screen; printing outputs exactly
 * one 4×6 inch page.
 */
const StorePosterPage: React.FC = () => {
  const { t } = useTranslation();
  const { locationId = '' } = useParams<{ locationId: string }>();
  const [searchParams] = useSearchParams();
  const { isAuthenticated } = useSessionAuth();
  const { profile } = useUserProfileContext();
  const ownerPreview = isAuthenticated && Boolean(profile?.business?.id);
  const { store, loading, error } = useCatalogStore(locationId, {
    owner_preview: ownerPreview,
  });
  const [labelInput, setLabelInput] = useState(() => normalizeStorePosterLabel(searchParams.get('label')));
  const customLabel = normalizeStorePosterLabel(labelInput);
  const previewRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const ready = !loading && !error && Boolean(store);

  useLayoutEffect(() => {
    const el = previewRef.current;
    if (!ready || !el) return;
    const update = () => {
      const width = el.clientWidth;
      if (width > 0) setScale(Math.min(width, MAX_PREVIEW_WIDTH_PX) / POSTER_WIDTH_PX);
    };
    update();
    window.addEventListener('resize', update);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    observer?.observe(el);
    return () => {
      window.removeEventListener('resize', update);
      observer?.disconnect();
    };
  }, [ready]);

  const link = storeLinkFor(window.location.origin, store?.business_location_id ?? locationId);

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

  const nameLength = store.name.length;
  const nameSize = nameLength > 60 ? '11pt' : nameLength > 36 ? '13pt' : nameLength > 22 ? '17pt' : '22pt';

  return (
    <Box sx={{ py: '16px' }} className="store-poster-page">
      <SEOHead title={t('storePoster.pageTitle', 'Store poster')} noindex />
      <style>{`
        @page { size: 4in 6in; margin: 0; }
        @media print {
          body * { visibility: hidden !important; }
          #store-poster, #store-poster * { visibility: visible !important; }
          #store-poster {
            position: fixed !important; left: 0 !important; top: 0 !important;
            width: 4in !important; height: 6in !important; min-height: 0 !important;
            max-width: none !important; transform: none !important;
            box-shadow: none !important; margin: 0 !important;
            break-inside: avoid; page-break-inside: avoid;
          }
          .store-poster-toolbar { display: none !important; }
          .store-poster-page { padding: 0 !important; }
          .store-poster-frame { width: 4in !important; height: 6in !important; }
          html, body { background: #fff !important; margin: 0 !important; padding: 0 !important; }
        }
      `}</style>
      <Stack className="store-poster-toolbar" spacing={1.5} sx={{ maxWidth: MAX_PREVIEW_WIDTH_PX, mx: 'auto', mb: 3 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ xs: 'stretch', sm: 'flex-start' }}>
          <TextField
            fullWidth
            size="small"
            label={t('storePoster.labelInput', 'Custom label (optional)')}
            placeholder={t('storePoster.labelPlaceholder', 'e.g. Table 4')}
            value={labelInput}
            onChange={(e) => setLabelInput(limitStorePosterLabel(e.target.value))}
            helperText={t('storePoster.labelCount', '{{count}}/{{max}} characters', {
              count: labelInput.length,
              max: STORE_POSTER_LABEL_MAX,
            })}
            slotProps={{
              htmlInput: {
                maxLength: STORE_POSTER_LABEL_MAX,
                'data-testid': 'store-poster-label-input',
              },
              inputLabel: { shrink: true },
            }}
          />
          <Button
            variant="contained"
            startIcon={<PrintOutlined />}
            onClick={() => window.print()}
            data-testid="store-poster-print"
            sx={{ minHeight: '40px', flexShrink: { sm: 0 }, minWidth: 0 }}
          >
            {t('storePoster.print', 'Print or save as PDF')}
          </Button>
        </Stack>
        <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center' }}>
          {t(
            'storePoster.printHint',
            'Prints on one 4×6 inch page. Choose 4×6 inch paper in the print dialog, or save it as a PDF.'
          )}
        </Typography>
      </Stack>
      <Box
        ref={previewRef}
        className="store-poster-preview"
        sx={{ width: '100%', display: 'flex', justifyContent: 'center' }}
      >
        <Box
          className="store-poster-frame"
          sx={{
            position: 'relative',
            flexShrink: 0,
            width: `${4 * scale}in`,
            height: `${6 * scale}in`,
          }}
        >
          <Box
            id="store-poster"
            data-testid="store-poster"
            sx={{
              width: '4in',
              height: '6in',
              boxSizing: 'border-box',
              position: 'absolute',
              left: 0,
              top: 0,
              transform: `scale(${scale})`,
              transformOrigin: 'top left',
              bgcolor: '#fff',
              color: '#0F172A',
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
            <Box
              sx={{
                height: '1.5mm',
                width: '100%',
                bgcolor: GOLD,
                flexShrink: 0,
              }}
            />
            <Box
              data-testid="store-poster-content"
              sx={{
                flex: 1,
                minHeight: 0,
                width: '100%',
                boxSizing: 'border-box',
                px: '6mm',
                py: '2.5mm',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'space-evenly',
                '& > *': { flexShrink: 0 },
              }}
            >
              <Box
                sx={{
                  width: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                }}
              >
                <Box
                  component="img"
                  src={rendasuaLogo}
                  alt="Rendasua"
                  sx={{
                    height: '10.5mm',
                    width: 'auto',
                    objectFit: 'contain',
                    mb: '1.8mm',
                  }}
                />
                <Typography
                  component="p"
                  sx={{
                    color: '#475569',
                    fontWeight: 600,
                    fontSize: '10pt',
                    lineHeight: 1.25,
                    letterSpacing: 0,
                    m: 0,
                  }}
                >
                  {t('storePoster.scanTo', 'Scan to order from')}
                </Typography>
                <Typography
                  variant="h2"
                  component="h1"
                  data-testid="store-poster-name"
                  sx={{
                    color: PRIMARY,
                    fontWeight: 800,
                    width: '100%',
                    lineHeight: 1.15,
                    fontSize: nameSize,
                    letterSpacing: '-0.01em',
                    mt: '0.8mm',
                    mb: 0,
                    overflowWrap: 'anywhere',
                    display: '-webkit-box',
                    WebkitLineClamp: nameLength > 36 ? 3 : 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                  }}
                  title={store.name}
                >
                  {store.name}
                </Typography>
              </Box>
              <Box
                data-testid="store-poster-qr-card"
                sx={{
                  // The outer ring leaves clear space outside the blue QR frame.
                  p: '1mm',
                  borderRadius: '5mm',
                  bgcolor: '#FBEFD0',
                  lineHeight: 0,
                }}
              >
                <Box
                  sx={{
                    border: '0.7mm solid',
                    borderColor: PRIMARY,
                    borderRadius: '3.8mm',
                    overflow: 'hidden',
                    bgcolor: '#fff',
                    lineHeight: 0,
                  }}
                >
                  <QRCodeSVG
                    value={link}
                    size={360}
                    level="M"
                    fgColor="#0F172A"
                    marginSize={4}
                    style={{
                      display: 'block',
                      width: customLabel ? '60mm' : '66mm',
                      height: customLabel ? '60mm' : '66mm',
                    }}
                    data-testid="store-poster-qr"
                  />
                </Box>
              </Box>
              <Box sx={{ width: '100%' }}>
                <Typography
                  sx={{
                    fontSize: '9.5pt',
                    lineHeight: 1.3,
                    letterSpacing: 0,
                    color: '#334155',
                    fontWeight: 500,
                    m: 0,
                    textWrap: 'balance',
                  }}
                >
                  {t('storePoster.how', 'Open your phone’s camera and point it at the code.')}
                </Typography>
                {customLabel ? (
                  <Box sx={{ mt: '2mm' }}>
                    <PosterLabel label={customLabel} />
                  </Box>
                ) : null}
              </Box>
            </Box>
            <Box
              className="store-poster-footer"
              data-testid="store-poster-footer"
              sx={{
                alignSelf: 'stretch',
                flexShrink: 0,
                bgcolor: PRIMARY,
                color: '#fff',
                py: '3mm',
                px: '5mm',
              }}
            >
              <Typography
                component="p"
                sx={{
                  fontWeight: 700,
                  fontSize: '12pt',
                  lineHeight: 1.25,
                  letterSpacing: 0,
                  color: '#fff',
                  m: 0,
                }}
              >
                {t('storePoster.getApp', 'Get the Rendasua app')}
              </Typography>
              <Typography
                sx={{
                  fontSize: '8.5pt',
                  textWrap: 'balance',
                  lineHeight: 1.3,
                  letterSpacing: 0,
                  mt: '0.8mm',
                  color: '#fff',
                }}
              >
                {t('storePoster.noApp', 'No app yet? The code takes you to our store page.')}
              </Typography>
              <Typography
                data-testid="store-poster-url"
                sx={{
                  fontSize: '9pt',
                  lineHeight: 1.3,
                  letterSpacing: 0,
                  mt: '1mm',
                  color: 'rgba(255,255,255,0.9)',
                  whiteSpace: 'nowrap',
                }}
              >
                https://www.rendasua.com
              </Typography>
            </Box>
          </Box>
        </Box>
      </Box>
    </Box>
  );
};

export default StorePosterPage;
