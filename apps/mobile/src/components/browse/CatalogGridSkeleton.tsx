import { StyleSheet, View } from 'react-native';
import { SkeletonBone } from '../common/SkeletonBone';

/** Compact client Home loading: product-card skeletons in the final 2-column grid shape. */
export function CatalogGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <View style={styles.grid} testID="catalog-grid-skeleton">
      {Array.from({ length: count }).map((_, k) => (
        <View key={k} style={styles.cell}>
          <View style={styles.img}>
            <SkeletonBone height={1} width="100%" borderRadius={0} style={StyleSheet.absoluteFillObject} />
          </View>
          <SkeletonBone height={13} width="80%" style={{ marginTop: 10 }} />
          <SkeletonBone height={13} width="45%" style={{ marginTop: 7 }} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 16, columnGap: 12, rowGap: 14 },
  cell: { width: '48%', flexGrow: 1, maxWidth: '49%' },
  img: {
    width: '100%',
    aspectRatio: 4 / 5,
    overflow: 'hidden',
    borderTopLeftRadius: 22,
    borderBottomRightRadius: 22,
    borderTopRightRadius: 8,
    borderBottomLeftRadius: 8,
  },
});
