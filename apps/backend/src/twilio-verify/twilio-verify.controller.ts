import {
  Controller,
  Post,
  Body,
  HttpCode,
  HttpStatus,
  UseGuards,
  Request,
  HttpException,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { TwilioVerifyService } from './twilio-verify.service';
import { AuthGuard } from '../auth/auth.guard';
import {
  DEFAULT_PHONE_VERIFY_CHANNEL,
  PhoneVerifyChannel,
  isPhoneVerifyChannel,
} from './twilio-verify.errors';

const HASURA_JWT_CLAIMS_NAMESPACE = 'https://hasura.io/jwt/claims';

@ApiTags('twilio-verify')
@Controller('twilio-verify')
@UseGuards(AuthGuard)
@ApiBearerAuth()
export class TwilioVerifyController {
  constructor(private readonly twilioVerifyService: TwilioVerifyService) {}

  private extractUserIdFromToken(request: any): string | null {
    try {
      const user = request.user;
      if (!user) return null;

      const claims = user[HASURA_JWT_CLAIMS_NAMESPACE];
      if (!claims) return null;

      return claims['x-hasura-user-id'] || claims['X-Hasura-User-Id'] || null;
    } catch {
      return null;
    }
  }

  private badRequest(code: string, error: string): HttpException {
    return new HttpException(
      { success: false, error, code },
      HttpStatus.BAD_REQUEST
    );
  }

  private resolveChannel(channel: unknown): PhoneVerifyChannel {
    if (channel === undefined || channel === null || channel === '') {
      return DEFAULT_PHONE_VERIFY_CHANNEL;
    }
    if (!isPhoneVerifyChannel(channel)) {
      throw this.badRequest(
        'PHONE_VERIFY_INVALID_CHANNEL',
        'Unsupported channel.'
      );
    }
    return channel;
  }

  @Post('start')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Start phone number verification (WhatsApp first, SMS fallback by default)',
  })
  @ApiResponse({
    status: 200,
    description: 'Verification started successfully',
    schema: {
      properties: {
        account_sid: { type: 'string' },
        service_sid: { type: 'string' },
        sid: { type: 'string' },
        status: { type: 'string', example: 'pending' },
        to: { type: 'string' },
        valid: { type: 'boolean' },
        channel: {
          type: 'string',
          enum: ['whatsapp', 'sms', 'call'],
          description: 'Channel the code was actually sent on',
        },
        requested_channel: {
          type: 'string',
          enum: ['whatsapp', 'sms', 'call'],
        },
        fallback_used: {
          type: 'boolean',
          description: 'True when WhatsApp failed and SMS was used instead',
        },
        fallback_reason: { type: 'string' },
        date_created: { type: 'string' },
        date_updated: { type: 'string' },
      },
    },
  })
  @ApiResponse({
    status: 400,
    description:
      'Bad request - body has { success: false, error, code, retry_after_seconds? }. code is one of PHONE_VERIFY_INVALID_NUMBER, PHONE_VERIFY_INVALID_CHANNEL',
  })
  @ApiResponse({
    status: 429,
    description:
      'Rate limited - code PHONE_VERIFY_MAX_ATTEMPTS or PHONE_VERIFY_RATE_LIMITED, with retry_after_seconds',
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized',
  })
  async startVerification(
    @Body()
    body: {
      phone_number: string;
      channel?: PhoneVerifyChannel;
    }
  ) {
    const channel = this.resolveChannel(body?.channel);
    if (!body?.phone_number || typeof body.phone_number !== 'string') {
      throw this.badRequest(
        'PHONE_VERIFY_INVALID_NUMBER',
        'Invalid phone number.'
      );
    }
    const result = await this.twilioVerifyService.startVerification(
      body.phone_number,
      channel
    );
    return {
      success: true,
      data: result,
    };
  }

  @Post('verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify phone number with code' })
  @ApiResponse({
    status: 200,
    description: 'Code verified successfully',
    schema: {
      properties: {
        account_sid: { type: 'string' },
        service_sid: { type: 'string' },
        sid: { type: 'string' },
        status: { type: 'string', example: 'approved' },
        to: { type: 'string' },
        valid: { type: 'boolean' },
        channel: { type: 'string' },
        date_created: { type: 'string' },
        date_updated: { type: 'string' },
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: 'Bad request - Invalid code or phone number',
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized',
  })
  async verifyCode(
    @Request() request: any,
    @Body()
    body: {
      phone_number: string;
      code: string;
    }
  ) {
    const userId = this.extractUserIdFromToken(request);
    const result = await this.twilioVerifyService.verifyCode(
      body.phone_number,
      body.code,
      userId || undefined
    );
    return {
      success: true,
      data: result,
    };
  }
}
