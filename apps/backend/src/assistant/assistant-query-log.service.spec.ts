import {
  ASSISTANT_REPLY_MAX_CHARS,
  AssistantQueryLogService,
  USER_MESSAGE_MAX_CHARS,
  cleanLogText,
  passesLuhn,
  redactSensitive,
  toInsertObject,
  type AssistantQueryLogEntry,
} from './assistant-query-log.service';

const baseEntry: AssistantQueryLogEntry = {
  threadId: 'thread-1',
  turnIndex: 2,
  channel: 'app',
  userId: '11111111-1111-4111-8111-111111111111',
  persona: 'client',
  locale: 'fr',
  countryCode: 'cm',
  userMessage: '  avez-vous du riz ?  ',
  assistantReply: ' Oui, voici du riz. ',
  intent: 'buy',
  toolsUsed: ['search_catalog'],
  cardsCount: 3,
  handoff: false,
  hadError: false,
  latencyMs: 812.4,
};

describe('assistant query log redaction', () => {
  it('validates Luhn', () => {
    expect(passesLuhn('4111111111111111')).toBe(true);
    expect(passesLuhn('4111111111111112')).toBe(false);
  });

  it('redacts Luhn-valid card numbers with spaces or dashes', () => {
    expect(redactSensitive('pay with 4111 1111 1111 1111 please')).toBe(
      'pay with [redacted-card] please'
    );
    expect(redactSensitive('card 4111-1111-1111-1111')).toBe('card [redacted-card]');
    expect(redactSensitive('amex 378282246310005')).toBe('amex [redacted-card]');
  });

  it('keeps long digit strings that are not card numbers', () => {
    expect(redactSensitive('order 1234567890123')).toBe('order 1234567890123');
    expect(redactSensitive('call +237 690 000 000')).toBe('call +237 690 000 000');
  });

  it('redacts bearer tokens and bare JWTs', () => {
    expect(redactSensitive('Authorization: Bearer abc.def-ghi_jkl123')).toBe(
      'Authorization: Bearer [redacted]'
    );
    expect(
      redactSensitive('token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.abc123XYZ_-')
    ).toBe('token [redacted-token]');
  });

  it('trims, redacts and truncates', () => {
    expect(cleanLogText('  hello  ', 2000)).toBe('hello');
    expect(cleanLogText('   ', 2000)).toBeNull();
    expect(cleanLogText(null, 2000)).toBeNull();
    expect(cleanLogText('x'.repeat(2500), USER_MESSAGE_MAX_CHARS)).toHaveLength(2000);
    const emoji = 'a'.repeat(1999) + '😀' + 'b';
    const cut = cleanLogText(emoji, USER_MESSAGE_MAX_CHARS)!;
    expect(cut).toBe('a'.repeat(1999));
  });
});

describe('toInsertObject', () => {
  it('maps fields to snake_case columns', () => {
    expect(toInsertObject(baseEntry)).toEqual({
      thread_id: 'thread-1',
      turn_index: 2,
      channel: 'app',
      user_id: '11111111-1111-4111-8111-111111111111',
      persona: 'client',
      locale: 'fr',
      country_code: 'CM',
      user_message: 'avez-vous du riz ?',
      assistant_reply: 'Oui, voici du riz.',
      intent: 'buy',
      tools_used: ['search_catalog'],
      cards_count: 3,
      handoff: false,
      had_error: false,
      latency_ms: 812,
    });
  });

  it('stores no reply on error and drops non-uuid user ids', () => {
    const row = toInsertObject({
      ...baseEntry,
      hadError: true,
      assistantReply: 'technical fallback',
      userId: 'not-a-uuid',
      threadId: undefined,
    });
    expect(row.assistant_reply).toBeNull();
    expect(row.had_error).toBe(true);
    expect(row.user_id).toBeNull();
    expect(row.thread_id).toBeNull();
  });

  it('bounds the reply to 4000 chars', () => {
    const row = toInsertObject({ ...baseEntry, assistantReply: 'r'.repeat(5000) });
    expect((row.assistant_reply as string).length).toBe(ASSISTANT_REPLY_MAX_CHARS);
  });
});

describe('AssistantQueryLogService', () => {
  it('inserts through the admin Hasura client', async () => {
    const hasura = { executeQuery: jest.fn().mockResolvedValue({}) };
    await new AssistantQueryLogService(hasura as any).record(baseEntry);
    expect(hasura.executeQuery).toHaveBeenCalledTimes(1);
    const [query, vars] = hasura.executeQuery.mock.calls[0];
    expect(query).toContain('insert_assistant_query_logs_one');
    expect(vars.object.user_message).toBe('avez-vous du riz ?');
  });

  it('swallows Hasura failures and warns', async () => {
    const hasura = { executeQuery: jest.fn().mockRejectedValue(new Error('hasura down')) };
    const service = new AssistantQueryLogService(hasura as any);
    const warn = jest.spyOn((service as any).logger, 'warn').mockImplementation(() => undefined);
    await expect(service.record(baseEntry)).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('hasura down'));
  });
});
