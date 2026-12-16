import { useClientFlags } from '../contexts/ClientFlagsContext';

/**
 * True when the "Remove background" option may be offered
 * (client flag `ai_background_removal_enabled`, default off). It reuses the
 * client flags the app already loads, so it adds no request.
 */
export function useBackgroundRemovalEnabled(): boolean {
  return useClientFlags().flags.ai_background_removal_enabled === true;
}
