import { describe, expect, it } from 'vitest';
import { parseItemConversationPush } from './itemConversationPush';

describe('parseItemConversationPush', () => {
  it('routes merchant inquiries and client answers to the correct persona', () => {
    expect(
      parseItemConversationPush({
        type: 'item_availability_inquiry',
        conversationId: 'c1',
        persona: 'business',
      })
    ).toEqual({ conversationId: 'c1', persona: 'business' });
    expect(
      parseItemConversationPush({ type: 'item_availability_confirmed', conversationId: 'c2' })
    ).toEqual({ conversationId: 'c2', persona: 'client' });
    expect(
      parseItemConversationPush({
        type: 'item_conversation_message',
        conversationId: 'c3',
        persona: 'business',
      })
    ).toEqual({ conversationId: 'c3', persona: 'business' });
  });

  it('ignores other notifications and payloads without a conversation', () => {
    expect(parseItemConversationPush(undefined)).toBeNull();
    expect(
      parseItemConversationPush({ type: 'user_thread_message', conversationId: 'c1' })
    ).toBeNull();
    expect(parseItemConversationPush({ type: 'item_availability_inquiry' })).toBeNull();
  });
});
