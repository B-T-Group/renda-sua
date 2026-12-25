import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Banner } from 'react-native-paper';
import { useAgentContractStatus } from '../../hooks/useAgentContractStatus';

export function AgentContractBanner() {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const status = useAgentContractStatus();

  if (!status?.required || status.signed) return null;

  return (
    <Banner
      visible
      actions={[
        {
          label: t('agentContract.review', 'Review agreement'),
          onPress: () => navigation.navigate('AgentAgreement'),
        },
      ]}
    >
      {t('agentContract.banner', 'Sign your agent agreement to start claiming deliveries.')}
    </Banner>
  );
}
