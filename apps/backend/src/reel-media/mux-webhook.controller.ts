import {
  Controller,
  Headers,
  HttpCode,
  HttpException,
  HttpStatus,
  Logger,
  Post,
  Req,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Public } from '../auth/public.decorator';
import type { Configuration } from '../config/configuration';
import { verifyMuxWebhookSignature } from '../mux/mux.util';
import {
  MuxWebhookService,
  type MuxWebhookEvent,
} from './mux-webhook.service';

@ApiTags('Mux Webhooks')
@Controller('webhooks')
export class MuxWebhookController {
  private readonly logger = new Logger(MuxWebhookController.name);

  constructor(
    private readonly muxWebhook: MuxWebhookService,
    private readonly config: ConfigService<Configuration>
  ) {}

  @Public()
  @Post('mux')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mux Video signed webhook receiver' })
  @ApiResponse({ status: 200, description: 'Webhook accepted' })
  @ApiResponse({ status: 401, description: 'Invalid Mux signature' })
  async handleMuxWebhook(
    @Req() req: Request,
    @Headers('mux-signature') signature?: string
  ) {
    const rawBody = this.extractRawBody(req);
    const secret = this.config.get('mux')?.webhookSecret;

    if (!verifyMuxWebhookSignature(rawBody, signature, secret)) {
      throw new HttpException(
        { received: false, message: 'Invalid Mux webhook signature' },
        HttpStatus.UNAUTHORIZED
      );
    }

    let event: MuxWebhookEvent;
    try {
      const text = Buffer.isBuffer(rawBody)
        ? rawBody.toString('utf8')
        : rawBody;
      event = JSON.parse(text) as MuxWebhookEvent;
    } catch {
      throw new HttpException(
        { received: false, message: 'Invalid JSON payload' },
        HttpStatus.BAD_REQUEST
      );
    }

    try {
      const result = await this.muxWebhook.handleEvent(event);
      return { received: true, ...result };
    } catch (error: any) {
      this.logger.error(
        `Mux webhook handling failed for ${event?.type}: ${error?.message}`
      );
      throw new HttpException(
        { received: false, message: 'Webhook processing failed' },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  private extractRawBody(req: Request): Buffer | string {
    const body = (req as unknown as { body?: unknown }).body;
    if (Buffer.isBuffer(body)) return body;
    if (typeof body === 'string') return body;
    if (body && typeof body === 'object') return JSON.stringify(body);
    return '';
  }
}
