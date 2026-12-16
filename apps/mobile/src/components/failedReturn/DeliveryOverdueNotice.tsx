import { useTranslation } from 'react-i18next';
import { NoticeBanner } from '../common/NoticeBanner';

/** The client's "late" state on an order that is still on its way: additive, no new actions. */
export function DeliveryOverdueNotice({ style }: { style?: object }) {
  const { t } = useTranslation();
  return (
    <NoticeBanner
      tone="warning"
      icon="clock-alert-outline"
      title={t('deliveryOverdue.badge')}
      message={t('deliveryOverdue.line')}
      style={style}
    />
  );
}
