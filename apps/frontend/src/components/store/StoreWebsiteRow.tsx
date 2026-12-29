import LanguageOutlinedIcon from '@mui/icons-material/LanguageOutlined';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';
import { safeWebsiteHref, websiteDisplayDomain } from '../../utils/businessWebsite';

/** "Website" row linking to the business website. Renders nothing when there is no valid http(s) website. */
export function StoreWebsiteRow({ websiteUrl }: { websiteUrl?: string | null }) {
  const { t } = useTranslation();
  const href = safeWebsiteHref(websiteUrl);
  const domain = href ? websiteDisplayDomain(href) : null;
  if (!href || !domain) return null;
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }} data-testid="store-website-row">
      <LanguageOutlinedIcon sx={{ fontSize: 18, color: '#0A4FB5' }} />
      <Typography variant="body2" color="text.secondary">
        {t('stores.infoSheet.website', 'Website')}
      </Typography>
      <Link
        href={href}
        target="_blank"
        rel="noopener noreferrer nofollow ugc"
        variant="body2"
        sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, fontWeight: 600 }}
      >
        {domain}
        <OpenInNewIcon sx={{ fontSize: 14 }} />
      </Link>
    </Box>
  );
}

export default StoreWebsiteRow;
