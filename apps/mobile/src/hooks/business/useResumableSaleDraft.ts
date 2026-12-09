import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { readListingWizardDraft } from '../../utils/listingWizardDraftStorage';
import {
  resumableSaleDraft,
  type ResumableSaleDraft,
} from '../../utils/addItemPhotoFirst';

/**
 * The unfinished add-item draft on this phone, read from local storage on focus
 * (no network). `ready` is true once the first read has finished, so Home can
 * hold its skeleton instead of letting the "Finish your item" row pop in.
 */
export function useResumableSaleDraft(enabled = true): {
  draft: ResumableSaleDraft | null;
  ready: boolean;
} {
  const [draft, setDraft] = useState<ResumableSaleDraft | null>(null);
  const [ready, setReady] = useState(!enabled);
  useFocusEffect(
    useCallback(() => {
      if (!enabled) {
        setDraft(null);
        setReady(true);
        return undefined;
      }
      let alive = true;
      void readListingWizardDraft('sale')
        .then((d) => {
          if (alive) setDraft(resumableSaleDraft(d));
        })
        .catch(() => undefined)
        .finally(() => {
          if (alive) setReady(true);
        });
      return () => {
        alive = false;
      };
    }, [enabled])
  );
  return { draft, ready };
}
