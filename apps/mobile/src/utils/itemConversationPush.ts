const ITEM_CONVERSATION_PUSH_TYPES = new Set([
  'item_availability_inquiry',
  'item_availability_confirmed',
  'item_availability_unavailable',
  'item_availability_reminder',
  'item_availability_closed',
  'item_conversation_message',
]);

export type ItemConversationPush = {
  conversationId: string;
  persona: 'client' | 'business';
};

export function parseItemConversationPush(
  data: Record<string, unknown> | undefined
): ItemConversationPush | null {
  if (!data || typeof data.type !== 'string' || !ITEM_CONVERSATION_PUSH_TYPES.has(data.type)) {
    return null;
  }
  const conversationId =
    typeof data.conversationId === 'string' ? data.conversationId.trim() : '';
  if (!conversationId) return null;
  const merchantPush =
    data.type === 'item_availability_inquiry' || data.type === 'item_availability_reminder';
  const persona =
    data.persona === 'business' || data.persona === 'client'
      ? data.persona
      : merchantPush
        ? 'business'
        : 'client';
  return { conversationId, persona };
}

