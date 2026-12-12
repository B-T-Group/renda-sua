import React, { useCallback, useMemo, useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from 'react-native-paper';
import { useTheme } from '../../contexts/ThemeContext';
import { PagedCarousel } from '../common/PagedCarousel';
import { AiReadyCard } from './AiReadyCard';
import type { AiReadyCard as AiReadyCardModel } from '../../utils/aiReady/aiReadyCards';
import type { AiReadyOutcome } from '../../hooks/business/useAiReadyCards';
import {
  AI_READY_PHOTO_ASPECT,
  AI_READY_REEL_ASPECT,
  aiReadyImageAreaHeight,
} from '../../utils/aiReady/aiReadyImageLayout';

export interface AiReadyCardsSectionProps {
  cards: AiReadyCardModel[];
  busyId: string | null;
  failedId: string | null;
  done: Record<string, AiReadyOutcome>;
  onOpen: (card: AiReadyCardModel) => void;
  onPrimary: (card: AiReadyCardModel) => void;
  onSecondary: (card: AiReadyCardModel) => void;
}

/**
 * Finished AI photo cleanups and new AI reels, placed with the live orders
 * so the seller sees them as soon as the dashboard opens.
 */
export function AiReadyCardsSection({
  cards,
  busyId,
  failedId,
  done,
  onOpen,
  onPrimary,
  onSecondary,
}: AiReadyCardsSectionProps) {
  const { t } = useTranslation();
  const { colors, spacing, typography } = useTheme();
  const { height: viewportHeight } = useWindowDimensions();
  const [pageWidth, setPageWidth] = useState(0);
  const [aspects, setAspects] = useState<Record<string, number>>({});

  // One reserved height for every carousel page so mixed aspect ratios
  // do not make the dashboard jump as the seller swipes.
  const carouselImageHeight = useMemo(() => {
    if (cards.length <= 1 || pageWidth <= 0) return undefined;
    // Inner width, inside the card's 1px border on each side (see AiReadyCard).
    const cardWidth = Math.max(0, pageWidth - spacing.md * 2 - 2);
    return Math.max(
      ...cards.map((card) =>
        aiReadyImageAreaHeight({
          cardWidth,
          aspect:
            aspects[card.id] ??
            (card.type === 'reel' ? AI_READY_REEL_ASPECT : AI_READY_PHOTO_ASPECT),
          viewportHeight,
        })
      )
    );
  }, [aspects, cards, pageWidth, spacing.md, viewportHeight]);

  const renderItem = useCallback(
    ({ item, width }: { item: AiReadyCardModel; index: number; width: number }) => (
      <AiReadyCard
        card={item}
        width={width}
        imageAreaHeight={carouselImageHeight}
        onImageAspect={(aspect) => {
          setAspects((prev) =>
            prev[item.id] === aspect ? prev : { ...prev, [item.id]: aspect }
          );
        }}
        busy={busyId === item.id}
        failed={failedId === item.id}
        outcome={done[item.id]}
        onOpen={() => onOpen(item)}
        onPrimary={() => onPrimary(item)}
        onSecondary={() => onSecondary(item)}
      />
    ),
    [busyId, carouselImageHeight, failedId, done, onOpen, onPrimary, onSecondary]
  );

  if (cards.length === 0) return null;

  return (
    <View
      testID="ai-ready-section"
      style={{ marginBottom: spacing.md }}
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width;
        if (w > 0 && Math.abs(w - pageWidth) > 1) setPageWidth(w);
      }}
      accessibilityRole="summary"
      accessibilityLabel={t(
        'business.dashboard.aiReady.sectionA11y',
        'Ready for you, {{count}}',
        { count: cards.length }
      )}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: spacing.sm,
        }}
      >
        <Text
          style={[typography.overline, { color: colors.text.secondary, letterSpacing: 0.8 }]}
        >
          {t('business.dashboard.aiReady.sectionTitle', 'Ready for you')}
        </Text>
        <Text variant="labelLarge" style={{ color: colors.primary.main }}>
          {cards.length}
        </Text>
      </View>
      {pageWidth > 0 ? (
        cards.length === 1 ? (
          renderItem({ item: cards[0], index: 0, width: pageWidth })
        ) : (
          <PagedCarousel
            data={cards}
            keyExtractor={(item) => item.id}
            renderItem={renderItem}
            pageWidth={pageWidth}
            autoAdvanceMs={null}
            showDots
            accessibilityLabelForIndex={(index, total) =>
              t('business.dashboard.aiReady.pageA11y', 'Card {{current}} of {{total}}', {
                current: index + 1,
                total,
              })
            }
          />
        )
      ) : (
        <View style={{ minHeight: 320 }} />
      )}
    </View>
  );
}
