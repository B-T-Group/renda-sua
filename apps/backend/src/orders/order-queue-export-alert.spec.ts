import { SendMessageCommand } from '@aws-sdk/client-sqs';
import { OrderQueueService } from './order-queue.service';

describe('OrderQueueService.sendExportOrderSubmittedMessage', () => {
  const previousQueueUrl = process.env.ORDER_STATUS_QUEUE_URL;

  beforeEach(() => {
    process.env.ORDER_STATUS_QUEUE_URL =
      'https://sqs.ca-central-1.amazonaws.com/123/order-status-changes-test.fifo';
  });

  afterEach(() => {
    if (previousQueueUrl === undefined) {
      delete process.env.ORDER_STATUS_QUEUE_URL;
    } else {
      process.env.ORDER_STATUS_QUEUE_URL = previousQueueUrl;
    }
  });

  function build() {
    const service = new OrderQueueService({ get: () => undefined } as any);
    const send = jest.fn().mockResolvedValue({ MessageId: 'm-1' });
    (service as any).sqsClient = { send };
    return { service, send };
  }

  const params = {
    exportOrderId: 'eo-1',
    bcNumber: 'BC-CM-2026-000034',
    bcVersion: 2,
    itemName: 'Widget',
    quantity: 3,
    unit: 'ea',
    buyerCountryCode: 'CM',
    sellerBusinessName: 'Biz',
    resubmitted: true,
  };

  it('sends an export_order.submitted event grouped by export order with a per-version dedup id', async () => {
    const { service, send } = build();
    await service.sendExportOrderSubmittedMessage(params);
    const cmd = send.mock.calls[0][0] as SendMessageCommand;
    expect(cmd.input.MessageGroupId).toBe('eo-1');
    expect(cmd.input.MessageDeduplicationId).toBe(
      'export_order.submitted:eo-1:v2'
    );
    const body = JSON.parse(String(cmd.input.MessageBody));
    expect(body).toEqual(
      expect.objectContaining({
        eventType: 'export_order.submitted',
        orderId: 'eo-1',
        bcNumber: 'BC-CM-2026-000034',
        itemName: 'Widget',
        quantity: 3,
        unit: 'ea',
        buyerCountryCode: 'CM',
        sellerBusinessName: 'Biz',
        resubmitted: true,
      })
    );
  });

  it('does not throw when SQS fails', async () => {
    const { service, send } = build();
    send.mockRejectedValue(new Error('sqs down'));
    await expect(
      service.sendExportOrderSubmittedMessage(params)
    ).resolves.toBeUndefined();
    send.mockRejectedValue('socket hang up');
    await expect(
      service.sendExportOrderSubmittedMessage(params)
    ).resolves.toBeUndefined();
  });

  it('does not send when the queue url is blank and keeps version 0 in the dedup id', async () => {
    const skipped = build();
    (skipped.service as any).queueUrl = '';
    await skipped.service.sendExportOrderSubmittedMessage(params);
    expect(skipped.send).not.toHaveBeenCalled();

    const { service, send } = build();
    await service.sendExportOrderSubmittedMessage({
      ...params,
      bcVersion: 0,
      resubmitted: false,
    });
    const cmd = send.mock.calls[0][0] as SendMessageCommand;
    expect(cmd.input.MessageDeduplicationId).toBe(
      'export_order.submitted:eo-1:v0'
    );
    const body = JSON.parse(String(cmd.input.MessageBody));
    expect(body.resubmitted).toBe(false);
  });
});
