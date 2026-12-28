import {
  Box,
  Chip,
  Container,
  Grid,
  Link,
  Paper,
  Typography,
  useTheme,
} from '@mui/material';
import React from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { useTrackPageView } from '../../hooks/useTrackPageView';
import { SEOHead } from '../seo';
import RelatedPagesSection from '../seo/RelatedPagesSection';
import type { AboutUsOfficeEntry } from './aboutUsOfficesData';
import { ABOUT_US_OFFICE_ENTRIES } from './aboutUsOfficesData';

function OfficeLocationCard({ office }: { office: AboutUsOfficeEntry }) {
  const { t } = useTranslation();
  const name = t(`aboutUs.offices.items.${office.id}.name`, office.nameDefault);
  const telHref = `tel:${office.phone.replace(/[^\d+]/g, '')}`;

  return (
    <Paper
      variant="outlined"
      sx={{
        p: 2.5,
        height: '100%',
        borderRadius: 2,
        borderColor: 'divider',
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mb: 1 }}>
        <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 600 }}>
          {name}
        </Typography>
        {office.isHeadOffice ? (
          <Chip
            size="small"
            label={t('aboutUs.offices.headOfficeBadge', 'Head office')}
            color="primary"
            variant="outlined"
          />
        ) : null}
      </Box>
      <Typography variant="body2" color="text.secondary" paragraph sx={{ mb: 1 }}>
        <strong>{t('aboutUs.offices.addressLabel', 'Address')}:</strong> {office.address}
      </Typography>
      <Typography variant="body2" color="text.secondary" paragraph sx={{ mb: 1 }}>
        <strong>{t('aboutUs.offices.phoneLabel', 'Phone')}:</strong>{' '}
        <Link href={telHref} color="inherit" underline="hover">
          {office.phone}
        </Link>
      </Typography>
      <Typography variant="body2" color="text.secondary">
        <strong>{t('aboutUs.email', 'Email')}:</strong>{' '}
        <Link href={`mailto:${office.email}`} underline="hover">
          {office.email}
        </Link>
      </Typography>
    </Paper>
  );
}

const AboutUsPage: React.FC = () => {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const theme = useTheme();
  useTrackPageView(pathname, t('aboutUs.title', 'About Us'));

  const structuredData = {
    '@context': 'https://schema.org',
    '@type': 'AboutPage',
    name: t('aboutUs.seo.title', 'About Rendasua — Local Buy-and-Rent Marketplace by Groupe BT'),
    url: 'https://rendasua.com/about',
    description: t(
      'aboutUs.seo.description',
      'Learn about Rendasua, the local buy-and-rent marketplace by Groupe BT serving Cameroon, Gabon, Canada, DR Congo, and Senegal.'
    ),
  };

  return (
    <Box
      sx={{
        minHeight: '100vh',
        backgroundColor: theme.palette.background.default,
        py: 4,
      }}
    >
      <SEOHead
        title={t('aboutUs.seo.title', 'About Rendasua — Local Buy-and-Rent Marketplace by Groupe BT')}
        description={t(
          'aboutUs.seo.description',
          'Learn about Rendasua, the local buy-and-rent marketplace by Groupe BT serving Cameroon, Gabon, Canada, DR Congo, and Senegal.'
        )}
        canonical="https://rendasua.com/about"
        structuredData={structuredData}
      />
      <Container maxWidth="lg">
        <Paper
          elevation={0}
          sx={{
            p: 4,
            borderRadius: 2,
            backgroundColor: theme.palette.background.paper,
          }}
        >
          <Typography
            variant="h3"
            component="h1"
            gutterBottom
            sx={{
              fontWeight: 600,
              color: theme.palette.primary.main,
              textAlign: 'center',
              mb: 4,
            }}
          >
            {t('aboutUs.title', 'About Us')}
          </Typography>

          <Box sx={{ mb: 4 }}>
            <Typography variant="h5" component="h2" gutterBottom sx={{ fontWeight: 600, mb: 2 }}>
              {t('aboutUs.whoWeAre', 'Who we are')}
            </Typography>
            <Typography variant="body1" paragraph>
              <Trans
                i18nKey="aboutUs.companyIntro"
                defaults="Rendasua is a Canadian-owned company, owned by <groupeLink>Groupe BT</groupeLink>. We were founded in 2023 and first launched in Gabon to make deliveries easier. Since 2025, we have expanded beyond deliveries to support online sales as well."
                components={{
                  groupeLink: (
                    <Link
                      href="https://www.groupe-bt.com"
                      target="_blank"
                      rel="noopener noreferrer"
                    />
                  ),
                }}
              />
            </Typography>
            <Typography variant="body1" paragraph sx={{ mb: 0 }}>
              {t(
                'aboutUs.parentCompanyText',
                'Groupe B&T is a project and facilities management company focused on real estate and socioeconomic innovation.'
              )}
            </Typography>
          </Box>

          <Box sx={{ mb: 4 }}>
            <Typography variant="h5" component="h2" gutterBottom sx={{ fontWeight: 600, mb: 2 }}>
              {t('aboutUs.ourMission', 'Our Mission')}
            </Typography>
            <Typography variant="body1" paragraph>
              {t(
                'aboutUs.missionText',
                'At Rendasua, we are dedicated to empowering local businesses, delivery agents, and customers by creating a seamless, efficient marketplace that connects communities and drives economic growth.'
              )}
            </Typography>
          </Box>

          <Box sx={{ mb: 4 }}>
            <Typography variant="h5" component="h2" gutterBottom sx={{ fontWeight: 600, mb: 2 }}>
              {t('aboutUs.whatWeDo', 'What We Do')}
            </Typography>
            <Typography variant="body1" paragraph>
              {t(
                'aboutUs.whatWeDoText',
                'Rendasua is a comprehensive platform that enables local businesses to showcase their products, manage inventory across multiple locations, and reach customers in their community. Our platform facilitates seamless order management, real-time delivery tracking, and efficient payment processing.'
              )}
            </Typography>
          </Box>

          <Box sx={{ mb: 4 }}>
            <Typography variant="h5" component="h2" gutterBottom sx={{ fontWeight: 600, mb: 2 }}>
              {t('aboutUs.ourOffices', 'Where to find us')}
            </Typography>
            <Typography variant="body1" paragraph>
              {t(
                'aboutUs.offices.intro',
                'Our teams work across Canada, Central Africa, and West Africa. Reach the location closest to you using the details below.'
              )}
            </Typography>
            <Grid container spacing={2}>
              {ABOUT_US_OFFICE_ENTRIES.map((office) => (
                <Grid key={office.id} size={{ xs: 12, md: 6 }}>
                  <OfficeLocationCard office={office} />
                </Grid>
              ))}
            </Grid>
          </Box>

          <Box sx={{ mb: 4 }}>
            <Typography variant="h5" component="h2" gutterBottom sx={{ fontWeight: 600, mb: 2 }}>
              {t('aboutUs.ourValues', 'Our Values')}
            </Typography>
            <Box component="ul" sx={{ pl: 2 }}>
              <Typography component="li" variant="body1" paragraph>
                <strong>{t('aboutUs.community', 'Community First')}:</strong>{' '}
                {t(
                  'aboutUs.communityText',
                  'We believe in strengthening local communities by supporting local businesses and creating opportunities for economic growth.'
                )}
              </Typography>
              <Typography component="li" variant="body1" paragraph>
                <strong>{t('aboutUs.innovation', 'Innovation')}:</strong>{' '}
                {t(
                  'aboutUs.innovationText',
                  'We continuously innovate to provide cutting-edge solutions that make business operations more efficient and customer experiences more delightful.'
                )}
              </Typography>
              <Typography component="li" variant="body1" paragraph>
                <strong>{t('aboutUs.transparency', 'Transparency')}:</strong>{' '}
                {t(
                  'aboutUs.transparencyText',
                  'We maintain transparency in all our operations, from pricing to delivery tracking, ensuring trust and reliability for all our users.'
                )}
              </Typography>
              <Typography component="li" variant="body1" paragraph>
                <strong>{t('aboutUs.accessibility', 'Accessibility')}:</strong>{' '}
                {t(
                  'aboutUs.accessibilityText',
                  'We make our platform accessible to businesses of all sizes, from small local shops to larger enterprises, ensuring everyone can benefit from our services.'
                )}
              </Typography>
            </Box>
          </Box>

          <Box sx={{ mb: 4 }}>
            <Typography variant="h5" component="h2" gutterBottom sx={{ fontWeight: 600, mb: 2 }}>
              {t('aboutUs.ourTeam', 'Our Team')}
            </Typography>
            <Typography variant="body1" paragraph>
              {t(
                'aboutUs.teamText',
                'Rendasua is built by Groupe BT across Canada, Cameroon, and Gabon, with technology and engineering led by IT Director Samuel Besong. Our teams work directly with local shops, restaurants, and delivery agents.'
              )}
            </Typography>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, mt: 1 }}>
              <Link href="https://www.linkedin.com/company/rendasua" target="_blank" rel="noopener noreferrer" underline="hover">LinkedIn</Link>
              <Link href="https://x.com/rendasuainc" target="_blank" rel="noopener noreferrer" underline="hover">X (@rendasuainc)</Link>
              <Link href="https://www.reddit.com/user/rendasua" target="_blank" rel="noopener noreferrer" underline="hover">Reddit (u/rendasua)</Link>
              <Link href="https://www.tiktok.com/@rendasua5" target="_blank" rel="noopener noreferrer" underline="hover">TikTok (@rendasua5)</Link>
            </Box>
          </Box>

          <Box sx={{ mb: 4 }}>
            <Typography variant="h5" component="h2" gutterBottom sx={{ fontWeight: 600, mb: 2 }}>
              {t('aboutUs.contactUs', 'Contact Us')}
            </Typography>
            <Typography variant="body1" paragraph>
              {t(
                'aboutUs.contactText',
                'We would love to hear from you! Whether you are a business owner looking to join our platform, a delivery agent interested in opportunities, or a customer with feedback, please reach out to us.'
              )}
            </Typography>
            <Typography variant="body1">
              <strong>{t('aboutUs.email', 'Email')}:</strong>{' '}
              {t('aboutUs.emailAddress', 'contact@rendasua.com')}
            </Typography>
          </Box>

          <Box sx={{ textAlign: 'center', mt: 4 }}>
            <Typography variant="body2" color="text.secondary">
              {t('aboutUs.lastUpdated', 'Last updated: April 2026')}
            </Typography>
          </Box>
        </Paper>
      </Container>
      <RelatedPagesSection
        breadcrumbs={[
          { label: t('nav.home', 'Home'), to: '/' },
          { label: t('aboutUs.title', 'About Us') },
        ]}
        links={[
          { to: '/pricing', title: t('nav.pricing', 'Pricing'), description: t('seo.relatedPages.pricingDesc', 'See Rendasua commission rates across Africa and Canada.') },
          { to: '/for-business', title: t('nav.forBusiness', 'For Business'), description: t('seo.relatedPages.forBusinessDesc', 'Open a verified local storefront in under 5 minutes.') },
          { to: '/support', title: t('footer.support', 'Support'), description: t('seo.relatedPages.supportDesc', 'Contact our support team by phone, email, or WhatsApp.') },
          { to: '/faq', title: t('footer.faq', 'FAQ'), description: t('seo.relatedPages.faqDesc', 'Read answers on orders, refunds, and supported markets.') },
        ]}
      />
    </Box>
  );
};

export default AboutUsPage;
