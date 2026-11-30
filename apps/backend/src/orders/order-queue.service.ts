import {
  SQSClient,
  SendMessageCommand,
  SendMessageCommandInput,
} from '@aws-sdk/client-sqs';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Configuration } from '../config/configuration';

@Injectable()
export class OrderQueueService {
  private readonly logger = new Logger(OrderQueueService.name);
  private sqsClient: SQSClient;
  private queueUrl: string | undefined;

  constructor(private readonly configService: ConfigService<Configuration>) {
    const awsConfig = this.configService.get('aws');
    const region =
      awsConfig?.region ||
      process.env.AWS_REGION ||
      'ca-central-1';
    this.sqsClient = new SQSClient({ region });

    // Build queue URL from template if not provided via environment variable
    const explicitQueueUrl = process.env.ORDER_STATUS_QUEUE_URL;
    if (explicitQueueUrl) {
      this.queueUrl = explicitQueueUrl;
    } else {
      // Build from template: https://sqs.{region}.amazonaws.com/{accountId}/order-status-changes-{env}.fifo
      const awsRegion = awsConfig?.region || 'ca-central-1';
      const awsAccountId = process.env.AWS_ACCOUNT_ID || '235680477887';
      const nodeEnv = process.env.NODE_ENV || 'development';
      // Map NODE_ENV to CDK environment name (production -> production, else -> development)
      const envName = nodeEnv === 'production' ? 'production' : 'development';

      this.queueUrl = `https://sqs.${awsRegion}.amazonaws.com/${awsAccountId}/order-status-changes-${envName}.fifo`;
    }

    if (!this.queueUrl) {
      this.logger.warn(
        'ORDER_STATUS_QUEUE_URL not configured. SQS messages will not be sent.'
      );
    } else {
      this.logger.log(`SQS Queue URL configured: ${this.queueUrl}`);
    }
  }

  /**
   * Send order.created message to SQS queue
   */
  async sendOrderCreatedMessage(orderId: string): Promise<void> {
    if (!this.queueUrl) {
      this.logger.debug('Skipping SQS message - queue URL not configured');
      return;
    }

    const message = {
      eventType: 'order.created',
      orderId,
      timestamp: new Date().toISOString(),
    };

    await this.sendMessage(message);
  }

  /**
   * Send order.completed message to SQS queue
   */
  async sendOrderCompletedMessage(orderId: string): Promise<void> {
    if (!this.queueUrl) {
      this.logger.debug('Skipping SQS message - queue URL not configured');
      return;
    }

    const message = {
      eventType: 'order.completed',
      orderId,
      timestamp: new Date().toISOString(),
    };

    await this.sendMessage(message);
  }

  /**
   * Send order.status.updated message to SQS queue (processed asynchronously by Lambda).
   */
  async sendOrderStatusUpdatedMessage(
    orderId: string,
    previousStatus: string,
    newStatus: string,
    actorUserId?: string | null
  ): Promise<void> {
    if (!this.queueUrl) {
      this.logger.debug('Skipping SQS message - queue URL not configured');
      return;
    }

    const message: Record<string, unknown> = {
      eventType: 'order.status.updated',
      orderId,
      timestamp: new Date().toISOString(),
      status: newStatus,
      previousStatus,
    };
    if (actorUserId != null && String(actorUserId).trim() !== '') {
      message.actorUserId = String(actorUserId).trim();
    }

    await this.sendMessage(message);
  }

  /**
   * Send order.cancelled message to SQS queue
   */
  async sendOrderCancelledMessage(
    orderId: string,
    cancelledBy: 'client' | 'business' | 'system',
    cancellationReason?: string,
    previousStatus?: string,
    dedupId?: string,
    opts: { strict?: boolean } = {}
  ): Promise<void> {
    if (!this.queueUrl) {
      this.logger.debug('Skipping SQS message - queue URL not configured');
      return;
    }

    const message = {
      eventType: 'order.cancelled',
      orderId,
      timestamp: new Date().toISOString(),
      cancelledBy,
      cancellationReason,
      previousStatus,
      orderStatus: 'cancelled',
    };

    await this.sendMessage(message, dedupId, opts.strict === true);
  }

  /**
   * Export orders: ask the order-status Lambda to post the admin Slack alert
   * (same webhook/channel as order alerts) for a new or resubmitted export order.
   * Dedup per BC version so an API retry never posts the same alert twice.
   */
  async sendExportOrderSubmittedMessage(params: {
    exportOrderId: string;
    bcNumber: string | null;
    bcVersion: number;
    itemName: string;
    quantity: number;
    unit?: string | null;
    buyerCountryCode: string;
    sellerBusinessName?: string | null;
    resubmitted: boolean;
  }): Promise<void> {
    if (!this.queueUrl) {
      this.logger.debug('Skipping SQS message - queue URL not configured');
      return;
    }
    const message = {
      eventType: 'export_order.submitted',
      orderId: params.exportOrderId,
      timestamp: new Date().toISOString(),
      bcNumber: params.bcNumber,
      itemName: params.itemName,
      quantity: params.quantity,
      unit: params.unit ?? null,
      buyerCountryCode: params.buyerCountryCode,
      sellerBusinessName: params.sellerBusinessName ?? null,
      resubmitted: params.resubmitted,
    };
    await this.sendMessage(
      message,
      `export_order.submitted:${params.exportOrderId}:v${params.bcVersion}`
    );
  }

  /**
   * Send message to SQS FIFO queue
   */
  /** `strict`: rethrow a send failure (#627: the admin cancel lists it in failedSteps). */
  private async sendMessage(
    message: Record<string, unknown>,
    dedupId?: string,
    strict = false
  ): Promise<void> {
    if (!this.queueUrl) {
      return;
    }

    try {
      const messageBody = JSON.stringify(message);

      // For FIFO queues, use MessageGroupId (required) and MessageDeduplicationId (optional with content-based deduplication)
      // Per-order group so different orders process in parallel; same order stays ordered.
      const orderId = message.orderId;
      const input: SendMessageCommandInput = {
        QueueUrl: this.queueUrl,
        MessageBody: messageBody,
        MessageGroupId:
          typeof orderId === 'string' && orderId.length > 0
            ? orderId
            : 'order-status-events',
      };

      // Add explicit deduplication ID if provided (e.g., order.cancelled:<orderId>)
      if (dedupId && typeof dedupId === 'string' && dedupId.length > 0) {
        input.MessageDeduplicationId = dedupId;
      }

      const command = new SendMessageCommand(input);
      const response = await this.sqsClient.send(command);

      this.logger.log(
        `Successfully sent ${message.eventType} message to SQS for order ${message.orderId}. MessageId: ${response.MessageId}`
      );
    } catch (error: unknown) {
      // Never swallow silently: log at error level with the order/event context
      // so a lost order-status notification can be traced and replayed. Only
      // rethrow when `strict` (SQS failures shouldn't break order operations).
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      const errorName = error instanceof Error ? error.name : 'UnknownError';
      const errorStack = error instanceof Error ? error.stack : undefined;
      this.logger.error(
        `Failed to send ${message.eventType} message to SQS for order ${message.orderId} ` +
          `(${OrderQueueService.describeContext(message, dedupId, strict)}): ${errorName}: ${errorMessage}`,
        errorStack
      );
      if (strict) throw error;
    }
  }

  /** Non-sensitive message context for failure logs (no free-text reasons). */
  static describeContext(
    message: Record<string, unknown>,
    dedupId?: string,
    strict = false
  ): string {
    const parts: string[] = [];
    for (const key of ['previousStatus', 'status', 'cancelledBy', 'actorUserId']) {
      const v = message[key];
      if (v != null && String(v) !== '') parts.push(`${key}=${String(v)}`);
    }
    if (dedupId) parts.push(`dedupId=${dedupId}`);
    parts.push(`strict=${strict}`);
    return parts.join(' ');
  }
}
