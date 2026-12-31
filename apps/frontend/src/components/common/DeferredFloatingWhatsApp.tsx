import { Box, CircularProgress } from '@mui/material';
import { Suspense, lazy, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useIsLoginDialogOpen } from '../auth/LoginCreateAccountLink';
import { FOR_BUSINESS_WHATSAPP_BOTTOM_VAR } from '../../hooks/useMobileBottomBar';

const FloatingWhatsApp = lazy(() =>
  import(
    /* webpackChunkName: "vendor-whatsapp-widget" */
    '@digicroz/react-floating-whatsapp'
  ).then((m) => ({ default: m.FloatingWhatsApp }))
);

export interface DeferredFloatingWhatsAppProps {
  whatsappBottomOffset: number;
  hidden: boolean;
}

export function DeferredFloatingWhatsApp({
  whatsappBottomOffset,
  hidden,
}: DeferredFloatingWhatsAppProps) {
  const { t } = useTranslation();
  const [mountWidget, setMountWidget] = useState(false);
  const loginOpen = useIsLoginDialogOpen();

  useEffect(() => {
    if (hidden) return;
    let idleId: number | undefined;
    let timeoutId: number | undefined;
    const w = window as Window & {
      requestIdleCallback?: (
        cb: () => void,
        opts?: { timeout?: number }
      ) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      idleId = w.requestIdleCallback(() => setMountWidget(true), {
        timeout: 4000,
      });
    } else {
      timeoutId = window.setTimeout(() => setMountWidget(true), 2000);
    }
    return () => {
      if (idleId != null && typeof w.cancelIdleCallback === 'function') {
        w.cancelIdleCallback(idleId);
      }
      if (timeoutId != null) window.clearTimeout(timeoutId);
    };
  }, [hidden]);

  if (hidden || !mountWidget) return null;

  const bottom = `max(${whatsappBottomOffset}px, var(${FOR_BUSINESS_WHATSAPP_BOTTOM_VAR}, 0px))`;

  return (
    <Suspense
      fallback={
        <Box
          sx={{
            position: 'fixed',
            bottom,
            right: 24,
            zIndex: 1200,
          }}
        >
          <CircularProgress size={28} />
        </Box>
      }
    >
      <Box sx={{ display: loginOpen ? 'none' : 'contents' }}>
        <FloatingWhatsApp
          phoneNumber="18556488855"
          accountName={t('support.whatsapp.accountName', 'Rendasua Support')}
          statusMessage={t(
            'support.whatsapp.statusMessage',
            'Typically replies within 1 hour'
          )}
          chatMessage={t(
            'support.whatsapp.chatMessage',
            'Hello! How can we help you today?'
          )}
          placeholder={t('support.whatsapp.placeholder', 'Type a message...')}
          allowClickAway={true}
          allowEsc={true}
          notification={false}
          buttonStyle={{ bottom, right: '24px' }}
          chatboxStyle={{
            bottom: `max(7rem, calc(var(${FOR_BUSINESS_WHATSAPP_BOTTOM_VAR}, 0px) + 68px))`,
          }}
          darkMode={false}
        />
      </Box>
    </Suspense>
  );
}
