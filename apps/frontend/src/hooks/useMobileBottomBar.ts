import { useLayoutEffect, useState } from 'react';

export const APP_DOWNLOAD_BANNER_HEIGHT_VAR = '--app-download-banner-height';
export const FOR_BUSINESS_WHATSAPP_BOTTOM_VAR =
  '--for-business-whatsapp-bottom';

type BottomBar = 'banner' | 'cta';
const heights: Record<BottomBar, number> = { banner: 0, cta: 0 };

function publish() {
  const style = document.documentElement.style;
  const set = (name: string, value: number) => {
    if (value > 0) style.setProperty(name, `${value}px`);
    else style.removeProperty(name);
  };
  set(APP_DOWNLOAD_BANNER_HEIGHT_VAR, heights.banner);
  set(
    FOR_BUSINESS_WHATSAPP_BOTTOM_VAR,
    heights.cta > 0 ? heights.banner + heights.cta + 12 : 0
  );
}

/** Shares the rendered height of fixed bottom controls without rerendering the app. */
export function useMobileBottomBar(bar: BottomBar, enabled = true) {
  const [element, setElement] = useState<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    if (!element || !enabled) return;
    const update = () => {
      heights[bar] = element.getBoundingClientRect().height;
      publish();
    };
    update();
    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    observer?.observe(element, { box: 'border-box' });
    window.addEventListener('resize', update);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', update);
      heights[bar] = 0;
      publish();
    };
  }, [bar, element, enabled]);

  return setElement;
}
