import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Snackbar, Text } from 'react-native-paper';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ItemBasicsEditor } from '../../components/business/item-edit/ItemBasicsEditor';
import { ItemLegacySectionEditor } from '../../components/business/item-edit/ItemLegacySectionEditor';
import { ItemPhotosEditor } from '../../components/business/item-edit/ItemPhotosEditor';
import { ItemPriceEditor } from '../../components/business/item-edit/ItemPriceEditor';
import { ItemStockEditor } from '../../components/business/item-edit/ItemStockEditor';
import { resubmitNote } from '../../components/business/item-edit/itemEditCopy';
import { useTheme } from '../../contexts/ThemeContext';
import { useProfileMe } from '../../hooks/useProfileMe';
import type { BusinessRootStackParamList } from '../../navigation/types';
import { businessApi } from '../../services/businessApi';
import type { BusinessCatalogItem } from '../../types/business/items';

type Props = NativeStackScreenProps<BusinessRootStackParamList, 'BusinessItemEditor'>;

/** Phone host for one item section editor (presented as a sheet over the item page). */
export default function BusinessItemEditorScreen({ route, navigation }: Props) {
  const { itemId, section } = route.params;
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { me } = useProfileMe();
  const [item, setItem] = useState<BusinessCatalogItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [snack, setSnack] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await businessApi.catalog.getItem(itemId);
      setItem(res.success && res.data?.item ? res.data.item : null);
    } catch {
      setItem(null);
    } finally {
      setLoading(false);
    }
  }, [itemId]);

  useEffect(() => {
    void load();
  }, [load]);

  const close = useCallback(() => navigation.goBack(), [navigation]);
  const saved = useCallback(
    (message: string) => {
      navigation.navigate('BusinessItemDetail', { itemId, savedMessage: message });
    },
    [itemId, navigation]
  );

  if (loading) return <ActivityIndicator style={{ marginTop: 48 }} />;
  if (!item) {
    return (
      <Text style={{ padding: 16, color: colors.text.secondary }}>
        {t('business.items.notFound', 'Item not found')}
      </Text>
    );
  }
  const note = resubmitNote(t, item);
  const businessId = me?.business?.id ?? '';

  return (
    <View style={{ flex: 1, backgroundColor: colors.surfaceModal }}>
      {section === 'photos' ? (
        <ItemPhotosEditor
          item={item}
          businessId={businessId}
          aiTokens={me?.business?.ai_tokens ?? 0}
          note={note}
          onClose={close}
          onReload={() => void load()}
          onSaved={saved}
          onMessage={setSnack}
        />
      ) : section === 'basics' ? (
        <ItemBasicsEditor itemId={itemId} note={note} onClose={close} onSaved={saved} />
      ) : section === 'price' ? (
        <ItemPriceEditor
          item={item}
          businessId={businessId}
          note={note}
          onClose={close}
          onReload={() => void load()}
          onSaved={saved}
          onMessage={setSnack}
        />
      ) : section === 'stock' ? (
        <ItemStockEditor item={item} onClose={close} onReload={() => void load()} onSaved={saved} onMessage={setSnack} />
      ) : (
        <ItemLegacySectionEditor
          item={item}
          section="delivery"
          onClose={close}
          onReload={() => void load()}
          onMessage={setSnack}
          onOpenFulfillment={() => navigation.navigate('BusinessItemFulfillment', { itemId })}
        />
      )}
      <Snackbar visible={!!snack} onDismiss={() => setSnack(null)} duration={3000}>
        {snack}
      </Snackbar>
    </View>
  );
}
