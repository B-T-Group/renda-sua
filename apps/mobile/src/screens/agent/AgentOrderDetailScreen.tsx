import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { observer } from 'mobx-react-lite';
import { useFocusEffect } from '@react-navigation/native';
import { IconButton } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { AssistantIconButton } from '../../components/common/AssistantIconButton';
import { OrderMessageHeaderButton } from '../../components/orders/OrderMessageHeaderButton';
import { useTheme } from '../../contexts/ThemeContext';
import { useAgentHomeFocus } from '../../contexts/AgentHomeFocusContext';
import { useProfileMe } from '../../hooks/useProfileMe';
import { useOrderDetail } from '../../hooks/useOrderDetail';
import { useStore } from '../../stores/RootStore';
import {
  assistantViewer,
  canSeeRendaCharacter,
} from '../../utils/assistantLauncher';
import OrderDetailAgentView, {
  AgentOrderDetailMoreRegisterContext,
} from '../shared/orderDetail/OrderDetailAgentView';
import type { OrderDetailScreenProps } from '../shared/orderDetail/types';

type Props = OrderDetailScreenProps;

function AgentOrderDetailScreenBase(props: Props) {
  const { navigation, route } = props;
  const { orderId, openMessages, highlightMessageId } = route.params;
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { auth, persona } = useStore();
  const viewer = assistantViewer(auth.isAuthenticated, persona.activePersona);
  const { me } = useProfileMe();
  const { order } = useOrderDetail(orderId);
  const { setOrderDetailFocused } = useAgentHomeFocus();
  const [morePress, setMorePress] = useState<(() => void) | null>(null);
  const agentId = me?.agent?.id;
  const canSeeMessages =
    Boolean(agentId) &&
    Boolean(order?.assigned_agent_id) &&
    order?.assigned_agent_id === agentId;

  useFocusEffect(
    useCallback(() => {
      setOrderDetailFocused(true);
      return () => setOrderDetailFocused(false);
    }, [setOrderDetailFocused])
  );

  const moreRegister = useMemo(
    () => ({
      setMorePress,
    }),
    []
  );

  const openAssistant = useCallback(() => {
    navigation.navigate('AssistantChat' as never, {
      context: {
        type: 'order_detail',
        orderId,
        orderNumber: order?.order_number || undefined,
        orderStatus: order?.current_status || undefined,
      },
    } as never);
  }, [navigation, order?.current_status, order?.order_number, orderId]);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: t('orders.detailScreenTitle', 'Order detail'),
      headerBackVisible: false,
      headerLeft: () => (
        <Pressable
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel={t('common.back', 'Back')}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          style={{ marginLeft: 8, paddingVertical: 4, justifyContent: 'center' }}
        >
          <MaterialCommunityIcons name="arrow-left" size={24} color={colors.text.primary} />
        </Pressable>
      ),
      headerRight: () => (
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <AssistantIconButton
            onPress={openAssistant}
            character={canSeeRendaCharacter(viewer)}
          />
          {morePress ? (
            <IconButton
              icon="dots-vertical"
              size={22}
              onPress={morePress}
              accessibilityLabel={t('agentOrder.more.a11y', 'More actions')}
            />
          ) : null}
          {canSeeMessages ? (
            <OrderMessageHeaderButton
              onPress={() =>
                navigation.navigate('OrderMessages', {
                  orderId,
                  highlightMessageId,
                })
              }
            />
          ) : null}
        </View>
      ),
    });
  }, [
    navigation,
    t,
    colors.text.primary,
    orderId,
    highlightMessageId,
    canSeeMessages,
    morePress,
    openAssistant,
    viewer,
  ]);

  useEffect(() => {
    if (!openMessages || !canSeeMessages) return;
    navigation.setParams({ openMessages: undefined });
    navigation.navigate('OrderMessages', { orderId, highlightMessageId });
  }, [openMessages, canSeeMessages, orderId, highlightMessageId, navigation]);

  return (
    <AgentOrderDetailMoreRegisterContext.Provider value={moreRegister}>
      <OrderDetailAgentView {...props} />
    </AgentOrderDetailMoreRegisterContext.Provider>
  );
}

export default observer(AgentOrderDetailScreenBase);
