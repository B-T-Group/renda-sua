import { Injectable, Logger } from '@nestjs/common';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import type { AssistantChannel, AssistantLocale } from './assistant.types';

export const USER_MESSAGE_MAX_CHARS = 2000;
export const ASSISTANT_REPLY_MAX_CHARS = 4000;
const THREAD_ID_MAX_CHARS = 100;

export type AssistantIntent =
  | 'buy'
  | 'availability'
  | 'reorder'
  | 'track'
  | 'support'
  | 'rent'
  | 'question'
  | 'mixed'
  | 'food'
  | 'other';

export type AssistantQueryLogEntry = {
  threadId?: string | null;
  turnIndex: number;
  channel: AssistantChannel;
  userId?: string | null;
  persona?: string | null;
  locale?: AssistantLocale | null;
  countryCode?: string | null;
  userMessage: string;
  assistantReply?: string | null;
  intent: AssistantIntent | string;
  toolsUsed: string[];
  cardsCount: number;
  handoff: boolean;
  hadError: boolean;
  latencyMs: number | null;
};

const INSERT_QUERY_LOG = `
  mutation InsertAssistantQueryLog($object: assistant_query_logs_insert_input!) {
    insert_assistant_query_logs_one(object: $object) { id }
  }
`;

const BEARER = /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi;
/** 13–19 digits, optionally split by single spaces or dashes. */
const CARD_CANDIDATE = /(?<![\d])\d(?:[ -]?\d){12,18}(?![\d])/g;
/** JWT-shaped tokens pasted without the "Bearer" prefix. */
const JWT = /\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}(?![A-Za-z0-9_-])/g;

export function passesLuhn(digits: string): boolean {
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return digits.length > 0 && sum % 10 === 0;
}

/** Removes bearer tokens, JWTs and Luhn-valid payment card numbers. */
export function redactSensitive(text: string): string {
  return text
    .replace(BEARER, 'Bearer [redacted]')
    .replace(JWT, '[redacted-token]')
    .replace(CARD_CANDIDATE, (match) =>
      passesLuhn(match.replace(/\D/g, '')) ? '[redacted-card]' : match
    );
}

/** Trim, redact, then cut to `max` characters (never splits a surrogate pair). */
export function cleanLogText(text: string | null | undefined, max: number): string | null {
  if (text == null) return null;
  const cleaned = redactSensitive(String(text).trim());
  if (!cleaned) return null;
  if (cleaned.length <= max) return cleaned;
  let cut = cleaned.slice(0, max);
  const last = cut.charCodeAt(cut.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) cut = cut.slice(0, -1);
  return cut;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function toInsertObject(entry: AssistantQueryLogEntry): Record<string, unknown> {
  const userMessage = cleanLogText(entry.userMessage, USER_MESSAGE_MAX_CHARS) ?? '';
  const reply = entry.hadError
    ? null
    : cleanLogText(entry.assistantReply, ASSISTANT_REPLY_MAX_CHARS);
  const threadId = entry.threadId ? String(entry.threadId).trim().slice(0, THREAD_ID_MAX_CHARS) : null;
  return {
    thread_id: threadId || null,
    turn_index: Math.max(1, Math.floor(entry.turnIndex || 1)),
    channel: entry.channel,
    user_id: entry.userId && UUID.test(entry.userId) ? entry.userId : null,
    persona: entry.persona || null,
    locale: entry.locale || null,
    country_code: entry.countryCode ? entry.countryCode.toUpperCase().slice(0, 8) : null,
    user_message: userMessage,
    assistant_reply: reply,
    intent: entry.intent || 'other',
    tools_used: Array.isArray(entry.toolsUsed) ? entry.toolsUsed : [],
    cards_count: Math.max(0, Math.floor(entry.cardsCount || 0)),
    handoff: entry.handoff === true,
    had_error: entry.hadError === true,
    latency_ms:
      entry.latencyMs == null || !Number.isFinite(entry.latencyMs)
        ? null
        : Math.max(0, Math.round(entry.latencyMs)),
  };
}

/**
 * Append-only capture of assistant turns into public.assistant_query_logs for product analysis.
 * Callers must fire-and-forget: failures are swallowed and only logged as a warning.
 */
@Injectable()
export class AssistantQueryLogService {
  private readonly logger = new Logger(AssistantQueryLogService.name);

  constructor(private readonly hasura: HasuraSystemService) {}

  async record(entry: AssistantQueryLogEntry): Promise<void> {
    try {
      await this.hasura.executeQuery(INSERT_QUERY_LOG, { object: toInsertObject(entry) });
    } catch (error: any) {
      this.logger.warn(
        `Assistant query log insert failed (channel=${entry?.channel}): ${error?.message ?? error}`
      );
    }
  }
}
