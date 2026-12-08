import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { readListingWizardDraft } from '../../utils/listingWizardDraftStorage';
import {
  resumableSaleDraft,
  type ResumableSaleDraft,
} from '../../utils/addItemPhotoFirst';

/** The unfinished add-item draft on this phone, read from local storage on focus (no network). */
export function useResumableSaleDraft(
  enabled = true
): ResumableSaleDraft | null {
  const [draft, setDraft] = useState<ResumableSaleDraft | null>(null);
  useFocusEffect(
    useCallback(() => {
      if (!enabled) {
        setDraft(null);
        return undefined;
      }
      let alive = true;
      void readListingWizardDraft('sale').then((d) => {
        if (alive) setDraft(resumableSaleDraft(d));
      });
      return () => {
        alive = false;
      };
    }, [enabled])
  );
  return draft;
}
