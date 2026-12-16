import type { ParamListBase } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

export type OrdersStackParamList = {
  /** Agent Orders hub: open on one filter (old Active / Available tabs and deep links). */
  OrdersList: { filter?: 'all' | 'active' | 'available' | 'completed' } | undefined;
  OrderDetail: {
    orderId: string;
    openMessages?: boolean;
    highlightMessageId?: string;
    rate?: 'agent' | 'item';
    backTo?: 'orders' | 'home';
  };
  OrderMessages: {
    orderId: string;
    highlightMessageId?: string;
  };
};

/** Stack minimal pour l’écran détail (agent + client root). */
export type OrderDetailStackParamList = ParamListBase & {
  OrderDetail: {
    orderId: string;
    openMessages?: boolean;
    highlightMessageId?: string;
    rate?: 'agent' | 'item';
    backTo?: 'orders' | 'home';
  };
  OrderMessages: {
    orderId: string;
    highlightMessageId?: string;
  };
};

export type OrderDetailScreenProps = NativeStackScreenProps<OrderDetailStackParamList, 'OrderDetail'>;
