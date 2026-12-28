import { Box, Link, Typography } from '@mui/material';
import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { prepareArticleHtml } from '../../utils/blogContent';

const articleSx = {
  '& h2': { typography: 'h5', fontWeight: 700, mt: 4, mb: 1.5 },
  '& h3': { typography: 'h6', fontWeight: 700, mt: 3, mb: 1 },
  '& p': { typography: 'body1', mb: 2, lineHeight: 1.7 },
  '& ul, & ol': { pl: 3, mb: 2 },
  '& li': { mb: 0.75 },
  '& a': { color: 'primary.main' },
  '& blockquote': {
    borderLeft: 3,
    borderColor: 'primary.main',
    pl: 2,
    my: 2,
    color: 'text.secondary',
  },
  '& table': { width: '100%', borderCollapse: 'collapse', mb: 2 },
  '& th, & td': { border: '1px solid', borderColor: 'divider', p: 1, textAlign: 'left' },
  '& code': { fontFamily: 'monospace', fontSize: '0.9em' },
};

export function BlogArticleBody({ html }: { html: string }) {
  const { t } = useTranslation();
  const prepared = useMemo(() => prepareArticleHtml(html), [html]);

  return (
    <Box sx={articleSx}>
      {prepared.beforeHtml ? (
        <Box dangerouslySetInnerHTML={{ __html: prepared.beforeHtml }} />
      ) : null}
      {prepared.toc.length > 0 ? <BlogToc items={prepared.toc} title={t('blog.toc', 'Table of contents')} /> : null}
      <Box dangerouslySetInnerHTML={{ __html: prepared.afterHtml }} />
    </Box>
  );
}

function BlogToc({ items, title }: { items: { id: string; text: string }[]; title: string }) {
  return (
    <Box component="nav" aria-label={title} sx={{ my: 3, p: 2, bgcolor: 'action.hover', borderRadius: 2 }}>
      <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 700, mb: 1 }}>
        {title}
      </Typography>
      <Box component="ul" sx={{ m: 0, pl: 2 }}>
        {items.map((item) => (
          <li key={item.id}>
            <Link href={`#${item.id}`} underline="hover">
              {item.text}
            </Link>
          </li>
        ))}
      </Box>
    </Box>
  );
}
