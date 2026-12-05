import React from 'react';
import { observer } from 'mobx-react-lite';
import { useBusinessDashboardScreen } from '../../hooks/business/useBusinessDashboardScreen';
import { BusinessTodoView } from './BusinessTodoView';

/** Stack screen behind Home's attention block and Menu → My store → Store readiness.
 *  Uses the todo variant so opening this screen does not re-fetch Home-only
 *  order lists; shared cache lets it paint with data Home already loaded.
 */
function BusinessTodoScreenBase() {
  const props = useBusinessDashboardScreen({ variant: 'todo' });
  return <BusinessTodoView {...props} onDismissAllActions={() => void props.dismissAllActionsNeeded()} />;
}

export default observer(BusinessTodoScreenBase);
