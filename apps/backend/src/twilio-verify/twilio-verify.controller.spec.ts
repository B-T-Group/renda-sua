import { HttpException } from '@nestjs/common';
import { TwilioVerifyController } from './twilio-verify.controller';

describe('TwilioVerifyController', () => {
  const service = { startVerification: jest.fn(), verifyCode: jest.fn() };
  let controller: TwilioVerifyController;

  beforeEach(() => {
    jest.clearAllMocks();
    controller = new TwilioVerifyController(service as never);
  });

  it('defaults the channel to WhatsApp', async () => {
    service.startVerification.mockResolvedValue({ channel: 'whatsapp' });
    const result = await controller.startVerification({
      phone_number: '+237600000000',
    });
    expect(service.startVerification).toHaveBeenCalledWith(
      '+237600000000',
      'whatsapp'
    );
    expect(result).toEqual({ success: true, data: { channel: 'whatsapp' } });
  });

  it.each(['sms', 'call', 'whatsapp'] as const)(
    'passes the %s channel through',
    async (channel) => {
      service.startVerification.mockResolvedValue({ channel });
      await controller.startVerification({
        phone_number: '+237600000000',
        channel,
      });
      expect(service.startVerification).toHaveBeenCalledWith(
        '+237600000000',
        channel
      );
    }
  );

  it('rejects an unknown channel with a stable code', async () => {
    const promise = controller.startVerification({
      phone_number: '+237600000000',
      channel: 'telegram' as never,
    });
    await expect(promise).rejects.toBeInstanceOf(HttpException);
    await expect(promise).rejects.toMatchObject({
      response: { code: 'PHONE_VERIFY_INVALID_CHANNEL' },
    });
    expect(service.startVerification).not.toHaveBeenCalled();
  });

  it('rejects a missing phone number without calling Twilio', async () => {
    await expect(
      controller.startVerification({ phone_number: '' })
    ).rejects.toMatchObject({
      response: { code: 'PHONE_VERIFY_INVALID_NUMBER' },
    });
    expect(service.startVerification).not.toHaveBeenCalled();
  });
});
