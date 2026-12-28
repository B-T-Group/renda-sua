import { ArrowForward, NavigateNext } from '@mui/icons-material';
import {
  Box,
  Breadcrumbs,
  Card,
  CardActionArea,
  CardContent,
  Container,
  Grid,
  Link,
  Stack,
  Typography,
} from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink } from 'react-router-dom';

export interface RelatedPageLink {
  to: string;
  title: string;
  description: string;
}

export interface BreadcrumbItem {
  label: string;
  to?: string;
}

interface RelatedPagesSectionProps {
  breadcrumbs?: BreadcrumbItem[];
  heading?: string;
  links: RelatedPageLink[];
}

const RelatedPagesSection: React.FC<RelatedPagesSectionProps> = ({
  breadcrumbs,
  heading,
  links,
}) => {
  const { t } = useTranslation();

  return (
    <Box
      component="section"
      aria-label={heading || t('seo.relatedPages.heading', 'Explore more on Rendasua')}
      sx={{
        py: 5,
        borderTop: '1px solid',
        borderColor: 'divider',
        bgcolor: 'background.paper',
      }}
    >
      <Container maxWidth="lg">
        {breadcrumbs && breadcrumbs.length > 0 && (
          <Breadcrumbs
            aria-label="breadcrumb"
            separator={<NavigateNext fontSize="small" />}
            sx={{ mb: 3 }}
          >
            {breadcrumbs.map((crumb, idx) =>
              crumb.to && idx < breadcrumbs.length - 1 ? (
                <Link
                  key={crumb.label}
                  component={RouterLink}
                  to={crumb.to}
                  underline="hover"
                  color="text.secondary"
                  variant="body2"
                >
                  {crumb.label}
                </Link>
              ) : (
                <Typography key={crumb.label} color="text.primary" variant="body2" fontWeight={600}>
                  {crumb.label}
                </Typography>
              )
            )}
          </Breadcrumbs>
        )}

        <Typography
          component="h2"
          variant="h6"
          fontWeight={700}
          sx={{ mb: 2.5 }}
        >
          {heading || t('seo.relatedPages.heading', 'Explore more on Rendasua')}
        </Typography>

        <Grid container spacing={2}>
          {links.map((item) => (
            <Grid size={{ xs: 12, sm: 6, md: links.length >= 4 ? 3 : 4 }} key={item.to}>
              <Card
                variant="outlined"
                sx={{ height: '100%', borderRadius: 2 }}
              >
                <CardActionArea
                  component={RouterLink}
                  to={item.to}
                  sx={{ height: '100%', alignItems: 'flex-start', p: 0 }}
                >
                  <CardContent sx={{ height: '100%' }}>
                    <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1} sx={{ mb: 0.75 }}>
                      <Typography variant="subtitle2" fontWeight={700} color="primary.main">
                        {item.title}
                      </Typography>
                      <ArrowForward sx={{ fontSize: 16, color: 'primary.main', flexShrink: 0 }} />
                    </Stack>
                    <Typography variant="body2" color="text.secondary">
                      {item.description}
                    </Typography>
                  </CardContent>
                </CardActionArea>
              </Card>
            </Grid>
          ))}
        </Grid>
      </Container>
    </Box>
  );
};

export default RelatedPagesSection;
