import { HttpException } from '@nestjs/common';
import axios from 'axios';
import { TwilioVerifyService } from './twilio-verify.service';

jest.mock('axios');

const twilioError = (
  status: number,
  code?: number,
  headers: Record<string, string> = {}
) => ({
  response: { status, data: { code, message: 'twilio says no' }, headers },
});

const verification = (channel: string) => ({
  data: { sid: 'VE1', status: 'pending', channel, to: '+237600000000' },
});

describe('TwilioVerifyService', () => {
  const post = jest.fn();
  const hasura = { executeMutation: jest.fn() };
  let service: TwilioVerifyService;

  const channelsSent = () =>
    post.mock.calls.map(([, body]) => (body as URLSearchParams).get('Channel'));

  const rejection = async (promise: Promise<unknown>) => {
    try {
      await promise;
    } catch (e) {
      return e as HttpException;
    }
    throw new Error('expected rejection');
  };

  beforeEach(() => {
    jest.clearAllMocks();
    (axios.create as jest.Mock).mockReturnValue({ post });
    const config = {
      get: (key: string) =>
        ({
          TWILIO_ACCOUNT_SID: 'AC1',
          TWILIO_ACCOUNT_TOKEN: 'tok',
          TWILIO_VERIFY_SERVICE_SID: 'VA1',
        }[key] ?? ''),
    };
    service = new TwilioVerifyService(config as never, hasura as never);
  });

  describe('startVerification', () => {
    it('defaults to WhatsApp and reports it as the channel used', async () => {
      post.mockResolvedValueOnce(verification('whatsapp'));
      const result = await service.startVerification('+237600000000');
      expect(channelsSent()).toEqual(['whatsapp']);
      expect(result).toMatchObject({
        channel: 'whatsapp',
        requested_channel: 'whatsapp',
        fallback_used: false,
      });
    });

    it('sends SMS only when SMS is requested explicitly', async () => {
      post.mockResolvedValueOnce(verification('sms'));
      const result = await service.startVerification('+237600000000', 'sms');
      expect(channelsSent()).toEqual(['sms']);
      expect(result).toMatchObject({ channel: 'sms', fallback_used: false });
    });

    it.each([68008, 60428, 60223, 63024, 60410, 60200])(
      'falls back to SMS exactly once when WhatsApp fails with %s',
      async (code) => {
        post
          .mockRejectedValueOnce(twilioError(400, code))
          .mockResolvedValueOnce(verification('sms'));
        const result = await service.startVerification('+237600000000');
        expect(channelsSent()).toEqual(['whatsapp', 'sms']);
        expect(result).toMatchObject({
          channel: 'sms',
          requested_channel: 'whatsapp',
          fallback_used: true,
          fallback_reason: `TWILIO_${code}`,
        });
      }
    );

    it('falls back to SMS when Twilio answers WhatsApp with a 5xx', async () => {
      post
        .mockRejectedValueOnce(twilioError(503))
        .mockResolvedValueOnce(verification('sms'));
      const result = await service.startVerification('+237600000000');
      expect(result.fallback_used).toBe(true);
    });

    it('does not retry SMS more than once when the fallback also fails', async () => {
      post
        .mockRejectedValueOnce(twilioError(400, 68008))
        .mockRejectedValueOnce(twilioError(400, 21211));
      const error = await rejection(service.startVerification('+237600000000'));
      expect(post).toHaveBeenCalledTimes(2);
      expect(error.getStatus()).toBe(400);
      expect(error.getResponse()).toMatchObject({
        success: false,
        code: 'PHONE_VERIFY_INVALID_NUMBER',
      });
    });

    it.each([
      [60203, 'PHONE_VERIFY_MAX_ATTEMPTS', 429],
      [60212, 'PHONE_VERIFY_RATE_LIMITED', 429],
      [20429, 'PHONE_VERIFY_RATE_LIMITED', 429],
    ])(
      'does not fall back on %s and maps it to %s',
      async (code, mapped, status) => {
        post.mockRejectedValueOnce(twilioError(429, code));
        const error = await rejection(
          service.startVerification('+237600000000')
        );
        expect(post).toHaveBeenCalledTimes(1);
        expect(error.getStatus()).toBe(status);
        expect(error.getResponse()).toMatchObject({
          success: false,
          code: mapped,
        });
      }
    );

    it('returns a retry-after for max attempts, preferring the Retry-After header', async () => {
      post.mockRejectedValueOnce(twilioError(429, 60203));
      const defaulted = await rejection(
        service.startVerification('+237600000000')
      );
      expect(defaulted.getResponse()).toMatchObject({
        retry_after_seconds: 600,
      });

      post.mockRejectedValueOnce(
        twilioError(429, 60203, { 'retry-after': '42' })
      );
      const fromHeader = await rejection(
        service.startVerification('+237600000001')
      );
      expect(fromHeader.getResponse()).toMatchObject({
        retry_after_seconds: 42,
      });
    });

    it('maps invalid numbers and landlines without falling back', async () => {
      post.mockRejectedValueOnce(twilioError(400, 21211));
      const invalid = await rejection(
        service.startVerification('+237600000000')
      );
      expect(invalid.getResponse()).toMatchObject({
        code: 'PHONE_VERIFY_INVALID_NUMBER',
      });
      expect(post).toHaveBeenCalledTimes(1);

      post.mockRejectedValueOnce(twilioError(400, 60205));
      const landline = await rejection(
        service.startVerification('+237600000001', 'sms')
      );
      expect(landline.getResponse()).toMatchObject({
        code: 'PHONE_VERIFY_NOT_MOBILE',
      });
    });

    it('maps blocked deliveries when SMS was requested', async () => {
      post.mockRejectedValueOnce(twilioError(403, 60410));
      const error = await rejection(
        service.startVerification('+237600000000', 'sms')
      );
      expect(post).toHaveBeenCalledTimes(1);
      expect(error.getResponse()).toMatchObject({
        code: 'PHONE_VERIFY_BLOCKED',
      });
    });

    it('does not fall back or resend on a network timeout (no Twilio answer)', async () => {
      post.mockRejectedValueOnce(new Error('timeout of 0ms exceeded'));
      const error = await rejection(service.startVerification('+237600000000'));
      expect(post).toHaveBeenCalledTimes(1);
      expect(error.getResponse()).toMatchObject({
        code: 'PHONE_VERIFY_SEND_FAILED',
      });
    });

    it('does not send a raw Twilio message to the client', async () => {
      post.mockRejectedValueOnce(twilioError(429, 60203));
      const error = await rejection(service.startVerification('+237600000000'));
      expect(JSON.stringify(error.getResponse())).not.toContain(
        'twilio says no'
      );
    });

    it('coalesces concurrent starts for the same number into one send', async () => {
      let resolve!: (v: unknown) => void;
      post.mockReturnValueOnce(new Promise((r) => (resolve = r)));
      const first = service.startVerification('+237600000000');
      const second = service.startVerification('+237600000000');
      resolve(verification('whatsapp'));
      const [a, b] = await Promise.all([first, second]);
      expect(post).toHaveBeenCalledTimes(1);
      expect(a).toBe(b);
    });

    it('allows a new send once the previous one finished', async () => {
      post
        .mockResolvedValueOnce(verification('whatsapp'))
        .mockResolvedValueOnce(verification('whatsapp'));
      await service.startVerification('+237600000000');
      await service.startVerification('+237600000000');
      expect(post).toHaveBeenCalledTimes(2);
    });

    it('releases the in-flight slot after a failure', async () => {
      post
        .mockRejectedValueOnce(twilioError(429, 60203))
        .mockResolvedValueOnce(verification('whatsapp'));
      await rejection(service.startVerification('+237600000000'));
      await expect(
        service.startVerification('+237600000000')
      ).resolves.toBeDefined();
    });
  });

  describe('verifyCode', () => {
    it('marks the user verified on a valid code', async () => {
      post.mockResolvedValueOnce({ data: { valid: true, status: 'approved' } });
      await service.verifyCode('+237600000000', '123456', 'user-1');
      expect(hasura.executeMutation).toHaveBeenCalledTimes(1);
    });

    it.each([
      [60202, 429, 'PHONE_VERIFY_MAX_CHECKS'],
      [20404, 404, 'PHONE_VERIFY_CODE_EXPIRED'],
    ])('maps %s to %s', async (code, http, mapped) => {
      post.mockRejectedValueOnce(twilioError(http, code));
      const error = await rejection(
        service.verifyCode('+237600000000', '000000')
      );
      expect(error.getResponse()).toMatchObject({
        success: false,
        code: mapped,
      });
    });
  });
});
