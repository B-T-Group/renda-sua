import React from 'react';
import { observer } from 'mobx-react-lite';
import { useBusinessDashboardScreen } from '../../hooks/business/useBusinessDashboardScreen';
import { BusinessTodoView } from './BusinessTodoView';

/** Stack screen behind Home's attention block and Menu → My store → Store readiness. */
function BusinessTodoScreenBase() {
  const props = useBusinessDashboardScreen();
  return <BusinessTodoView {...props} onDismissAllActions={() => void props.dismissAllActionsNeeded()} />;
}

export default observer(BusinessTodoScreenBase);
