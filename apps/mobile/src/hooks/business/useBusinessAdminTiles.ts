import { useMemo } from 'react';
import { PlatformPermissions } from '../../constants/platformPermissions';
import { businessAdminTilesFor, type BusinessAdminTile } from '../../utils/businessAdminTiles';
import { useAdminDedicatedAgentsCapability } from '../useAdminDedicatedAgentsCapability';
import { usePermissions } from '../usePermissions';
import { useProfileMe } from '../useProfileMe';

/** Admin hub tiles the signed-in user may open (empty for non-admins). */
export function useBusinessAdminTiles(): { tiles: BusinessAdminTile[]; isAdmin: boolean } {
  const { me } = useProfileMe();
  const { can, isSuperuser } = usePermissions(me);
  const canManageAgents = isSuperuser || can(PlatformPermissions.MANAGE_AGENTS);
  const { visible: dedicatedAgents } = useAdminDedicatedAgentsCapability(canManageAgents);
  const tiles = useMemo(
    () => businessAdminTilesFor(can, isSuperuser, { dedicatedAgents }),
    [can, isSuperuser, dedicatedAgents]
  );
  return { tiles, isAdmin: tiles.length > 0 };
}
