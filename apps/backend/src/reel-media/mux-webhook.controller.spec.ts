import { createHmac } from 'crypto';
import { HttpException, HttpStatus } from '@nestjs/common';
import { MuxWebhookController } from './mux-webhook.controller';

describe('MuxWebhookController', () => {
  const muxWebhook = { handleEvent: jest.fn() };
  const secret = 'whsec_controller_test';
  const config = { get: jest.fn(() => ({ webhookSecret: secret })) };

  let controller: MuxWebhookController;

  beforeEach(() => {
    jest.clearAllMocks();
    controller = new MuxWebhookController(muxWebhook as never, config as never);
  });

  function signBody(raw: Buffer): string {
    const ts = Math.floor(Date.now() / 1000);
    const sig = createHmac('sha256', secret)
      .update(`${ts}.${raw.toString('utf8')}`, 'utf8')
      .digest('hex');
    return `t=${ts},v1=${sig}`;
  }

  it('accepts a validly signed Mux webhook event', async () => {
    const payload = { type: 'video.asset.deleted', data: { id: 'a1' } };
    const raw = Buffer.from(JSON.stringify(payload), 'utf8');
    muxWebhook.handleEvent.mockResolvedValueOnce({
      handled: true,
      action: 'asset_deleted_ack',
    });

    const result = await controller.handleMuxWebhook(
      { body: raw } as never,
      signBody(raw)
    );

    expect(result).toEqual({
      received: true,
      handled: true,
      action: 'asset_deleted_ack',
    });
    expect(muxWebhook.handleEvent).toHaveBeenCalledWith(payload);
  });

  it('rejects requests with invalid or missing Mux-Signature with 401', async () => {
    const raw = Buffer.from(JSON.stringify({ type: 'video.asset.ready' }));

    await expect(
      controller.handleMuxWebhook({ body: raw } as never, 't=123,v1=bad')
    ).rejects.toThrow(HttpException);

    try {
      await controller.handleMuxWebhook({ body: raw } as never, undefined);
    } catch (err: any) {
      expect(err.getStatus()).toBe(HttpStatus.UNAUTHORIZED);
    }
    expect(muxWebhook.handleEvent).not.toHaveBeenCalled();
  });

  it('rejects validly signed invalid JSON with 400', async () => {
    const raw = Buffer.from('not-json', 'utf8');

    try {
      await controller.handleMuxWebhook({ body: raw } as never, signBody(raw));
      fail('Expected HttpException');
    } catch (err: any) {
      expect(err).toBeInstanceOf(HttpException);
      expect(err.getStatus()).toBe(HttpStatus.BAD_REQUEST);
    }
  });
});
