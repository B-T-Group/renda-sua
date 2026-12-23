import { useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

/** Ask before leaving a focused editor that still has unsaved changes. */
export function useUnsavedLeave(dirty: boolean) {
  const { t } = useTranslation();
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  useEffect(() => {
    const onLeave = (event: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onLeave);
    return () => window.removeEventListener('beforeunload', onLeave);
  }, []);

  return useCallback(() => {
    if (!dirtyRef.current) return true;
    return window.confirm(
      t(
        'business.locations.hub.discardChanges',
        'You have unsaved changes. Leave without saving?'
      )
    );
  }, [t]);
}
