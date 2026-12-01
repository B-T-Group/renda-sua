import { HubTabs, type HubTabItem } from '../common/HubTabs';
import type { RentalHubGroup } from '../../utils/rentals';

export type RentalHubTab = HubTabItem<RentalHubGroup>;

export function RentalHubTabs({
  tabs,
  value,
  onChange,
}: {
  tabs: RentalHubTab[];
  value: RentalHubGroup;
  onChange: (next: RentalHubGroup) => void;
}) {
  return <HubTabs tabs={tabs} value={value} onChange={onChange} />;
}
