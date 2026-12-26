import React, { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../../contexts/ThemeContext';
import { buildUrlImportPreviewUrl } from '../../../services/urlImportApi';

export interface UrlImportPreviewImageProps {
  previewPath: string | null | undefined;
  authHeaders: Record<string, string> | null;
  size?: number;
  dimmed?: boolean;
  testID?: string;
}

export function UrlImportPreviewImage({
  previewPath,
  authHeaders,
  size = 64,
  dimmed = false,
  testID,
}: UrlImportPreviewImageProps) {
  const { colors, borderRadius } = useTheme();
  const [failed, setFailed] = useState(false);

  const uri = buildUrlImportPreviewUrl(previewPath);
  const canRender = Boolean(uri && authHeaders && !failed);

  return (
    <View
      style={[
        styles.box,
        {
          width: size,
          height: size,
          borderRadius: borderRadius.sm,
          backgroundColor: colors.pageBackground,
          borderColor: colors.divider,
          opacity: dimmed ? 0.55 : 1,
        },
      ]}
      testID={testID}
    >
      {canRender && uri && authHeaders ? (
        <Image
          source={{ uri, headers: authHeaders }}
          style={styles.img}
          resizeMode="cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <MaterialCommunityIcons
          name="image-outline"
          size={Math.round(size * 0.42)}
          color={colors.text.secondary}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  img: {
    width: '100%',
    height: '100%',
  },
});
