import { describe, expect, it } from 'vitest';
import { BUSINESS_ADMIN_TILE_IDS, businessAdminTilesFor } from './businessAdminTiles';
import { PlatformPermissions } from '../constants/platformPermissions';

const none = () => false;

describe('business admin hub tiles', () => {
  it('lists the 16 existing admin modules (12 Home cards + 4 Menu-only rows) plus Content reports', () => {
    expect(BUSINESS_ADMIN_TILE_IDS).toHaveLength(18);
    expect(new Set(BUSINESS_ADMIN_TILE_IDS).size).toBe(18);
    expect(BUSINESS_ADMIN_TILE_IDS).toContain('content-reports');
  });

  it('shows nothing to non-admins (no Admin button on Home)', () => {
    expect(businessAdminTilesFor(none, false, { dedicatedAgents: false })).toEqual([]);
  });

  it('shows every tile to superusers when the dedicated agents capability is on', () => {
    expect(businessAdminTilesFor(none, true, { dedicatedAgents: true })).toHaveLength(18);
    expect(businessAdminTilesFor(none, true, { dedicatedAgents: false }).map((t) => t.id)).not.toContain(
      'dedicated-agents'
    );
  });

  it('keeps each module behind its existing permission', () => {
    const only = (perm: string) => (p: string) => p === perm;
    const ids = (perm: string) =>
      businessAdminTilesFor(only(perm), false, { dedicatedAgents: false }).map((t) => t.id);
    expect(ids(PlatformPermissions.MODERATE_RENTALS)).toEqual(['rental-moderation', 'rental-ai-audit']);
    expect(ids(PlatformPermissions.MODERATE_ITEMS)).toEqual([
      'item-moderation',
      'item-ai-audit',
      'reel-moderation',
      'reel-ai-audit',
      'content-reports',
    ]);
    expect(ids(PlatformPermissions.MANAGE_BUSINESSES)).toEqual(['users', 'business-verification']);
    expect(ids(PlatformPermissions.RECHARGE_ACCOUNT)).toEqual(['hq-recharge']);
  });
});

describe('Boost a business tile (superuser)', () => {
  it('shows the tile to superusers only', () => {
    expect(businessAdminTilesFor(none, true, { dedicatedAgents: false }).map((t) => t.id)).toContain('boost-business');
    const allPerms = () => true;
    expect(businessAdminTilesFor(allPerms, false, { dedicatedAgents: true }).map((t) => t.id)).not.toContain('boost-business');
    const tile = businessAdminTilesFor(none, true, { dedicatedAgents: false }).find((t) => t.id === 'boost-business');
    expect(tile?.screen).toBe('AdminBoostBusinessPicker');
  });
});
