import { Body, Controller, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { ReqContext } from './req-context.decorator';
import type { RequestContext } from './request-context';
import { PhoneVerificationService } from './phone-verification.service';

@ApiTags('users')
@ApiBearerAuth()
@Controller('users/me/phone/verification')
export class PhoneVerificationController {
  constructor(private readonly phoneVerification: PhoneVerificationService) {}

  @Post('start')
  @HttpCode(HttpStatus.OK)
  @Throttle({ short: { limit: 5, ttl: 60000 } })
  @ApiOperation({ summary: 'Text a code to a phone the signed-in user wants to add' })
  @ApiResponse({ status: 200, description: 'Code sent (or number already verified)' })
  @ApiResponse({ status: 400, description: 'Invalid number, or a verified number is locked' })
  @ApiResponse({ status: 409, description: 'Number already used by another account' })
  @ApiResponse({ status: 429, description: 'Send cooldown, send caps or lockout' })
  start(
    @ReqContext() ctx: RequestContext,
    @Body() body: { phoneNumber?: string },
    @Req() req: Request
  ) {
    return this.phoneVerification.start(ctx.userId, body?.phoneNumber, req.ip);
  }

  @Post('confirm')
  @HttpCode(HttpStatus.OK)
  @Throttle({ short: { limit: 10, ttl: 60000 } })
  @ApiOperation({ summary: 'Confirm the code and save the phone as verified' })
  @ApiResponse({ status: 200, description: 'Phone saved and verified' })
  @ApiResponse({ status: 400, description: 'Wrong or expired code, or no pending code' })
  @ApiResponse({ status: 409, description: 'Number already used by another account' })
  @ApiResponse({ status: 429, description: 'Locked after too many wrong codes' })
  confirm(
    @ReqContext() ctx: RequestContext,
    @Body() body: { phoneNumber?: string; code?: string }
  ) {
    return this.phoneVerification.confirm(ctx.userId, body?.phoneNumber, body?.code);
  }
}
