import { PostHogCoreBase, PostHogCoreStateless } from '@posthog/core';
import { getEnvName } from '../config/auth0';
import { sanitizeHeyCatchEvent, type HeyCatchEvent } from './heycatchPrivacy';

const HEYCATCH_HOST = 'https://in.heycatch.ai';

type Client = { host?: string };
type BeforeSend = (
  this: Client,
  message: HeyCatchEvent
) => HeyCatchEvent | null;
type SendBatch = (
  this: Client,
  messages: (HeyCatchEvent | undefined)[],
  ...rest: unknown[]
) => Promise<unknown>;

let installed = false;

function context(): Record<string, string> {
  return {
    environment: getEnvName() === 'prod' ? 'production' : 'development',
    platform: 'mobile',
  };
}

/**
 * @heycatch/sdk 0.8.6 ignores beforeSend and masking options in React Native.
 * Its transport is @posthog/core, shared with the existing PostHog integration,
 * so only clients sending to HeyCatch are changed here.
 */
export function installHeyCatchMobilePrivacy(): boolean {
  if (installed) return true;
  const base = PostHogCoreBase?.prototype as unknown as
    | { _runBeforeSendOnMessage?: BeforeSend }
    | undefined;
  const transport = PostHogCoreStateless?.prototype as unknown as
    | { sendBatch?: SendBatch }
    | undefined;
  const beforeSend = base?._runBeforeSendOnMessage;
  const sendBatch = transport?.sendBatch;
  if (
    !base ||
    !transport ||
    typeof beforeSend !== 'function' ||
    typeof sendBatch !== 'function'
  ) {
    return false;
  }

  base._runBeforeSendOnMessage = function (message) {
    const result = beforeSend.call(this, message);
    if (this.host !== HEYCATCH_HOST || !result) return result;
    return sanitizeHeyCatchEvent(result, context());
  };

  transport.sendBatch = function (messages, ...rest) {
    if (this.host !== HEYCATCH_HOST) {
      return sendBatch.call(this, messages, ...rest);
    }
    const safe: (HeyCatchEvent | undefined)[] = [];
    for (const message of messages) {
      if (!message) {
        safe.push(message);
        continue;
      }
      const cleaned = sanitizeHeyCatchEvent(message, context());
      if (!cleaned) {
        // Fail closed: never transmit an event that could not be sanitized.
        return Promise.reject(new Error('HeyCatch event sanitization failed'));
      }
      safe.push(cleaned);
    }
    return sendBatch.call(this, safe, ...rest);
  };

  installed = true;
  return true;
}
