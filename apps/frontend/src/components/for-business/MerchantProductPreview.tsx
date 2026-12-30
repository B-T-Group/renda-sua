import { Box } from '@mui/material';
import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';

const MerchantProductPreviewContent = lazy(
  () => import('./MerchantProductPreviewContent')
);

/** A failed optional preview must not take down the rest of the landing page. */
class PreviewErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** Below the fold: load the preview code and its items only when the visitor approaches it. */
const MerchantProductPreview: React.FC = () => {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (visible) return;
    if (typeof IntersectionObserver === 'undefined' || !ref.current) {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '300px 0px' }
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [visible]);

  return (
    <Box
      ref={ref}
      data-testid="product-preview-anchor"
      sx={visible ? undefined : { minHeight: 1 }}
    >
      {visible && (
        <PreviewErrorBoundary>
          <Suspense fallback={<Box sx={{ minHeight: 400 }} />}>
            <MerchantProductPreviewContent />
          </Suspense>
        </PreviewErrorBoundary>
      )}
    </Box>
  );
};

export default MerchantProductPreview;
