import type { LocationSettingId } from './locationHub';

type HubUi = {
  selectedId?: string;
  section?: LocationSettingId;
  listOffset: number;
};

let hubUi: HubUi = { listOffset: 0 };

export function readLocationsHubUi(): HubUi {
  return hubUi;
}

export function writeLocationsHubUi(next: Partial<HubUi>): void {
  hubUi = { ...hubUi, ...next };
}

export function clearLocationsHubUi(): void {
  hubUi = { listOffset: 0 };
}
