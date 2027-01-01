import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Post,
  Query,
  Req,
  Res,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Platform } from './platform.decorator';
import { Public } from './public.decorator';
import { isHttpsRequest } from './session-cookie';
import {
  SOCIAL_PKCE_COOKIE_NAME,
  SocialAuthService,
} from './social-auth.service';
import type { ClientPlatform } from './platform.decorator';
import {
  MobileBrowserSocialCompleteDto,
  MobileBrowserSocialRefreshDto,
  MobileBrowserSocialStartDto,
  NativeSocialAuthDto,
  SocialFinishSignupDto,
  SocialLinkConfirmDto,
  SocialLinkStartDto,
} from './dto/social-auth.dto';

@ApiTags('auth-social')
@Controller('auth/social')
export class SocialAuthController {
  constructor(private readonly socialAuthService: SocialAuthService) {}

  @Public()
  @Get('providers')
  @ApiOperation({ summary: 'Return which social sign-in providers are configured' })
  getProviders() {
    return {
      success: true,
      providers: this.socialAuthService.getConfiguredProviders(),
    };
  }

  @Public()
  @Get('start')
  @ApiOperation({ summary: 'Start web social sign-in via Auth0 PKCE redirect' })
  @ApiQuery({ name: 'provider', enum: ['google', 'apple'] })
  startWebSocial(
    @Query('provider') provider: string,
    @Query('intent') intent: string | undefined,
    @Query('activities') activities: string | undefined,
    @Query('referralCode') referralCode: string | undefined,
    @Query('returnTo') returnTo: string | undefined,
    @Query('surface') surface: string | undefined,
    @Query('draftId') draftId: string | undefined,
    @Query('preferred_language') preferredLanguage: string | undefined,
    @Req() req: Request,
    @Res() res: Response
  ) {
    if (provider !== 'google' && provider !== 'apple') {
      throw new HttpException(
        { success: false, error: 'Unsupported social provider' },
        HttpStatus.BAD_REQUEST
      );
    }

    const { authorizeUrl, codeVerifier } =
      this.socialAuthService.buildWebAuthorizeRedirect({
        provider,
        intent,
        businessActivities: activities,
        referralCode,
        returnTo,
        surface,
        draftId,
        preferredLanguage,
      });

    res.cookie(SOCIAL_PKCE_COOKIE_NAME, codeVerifier, {
      httpOnly: true,
      secure: isHttpsRequest(req),
      sameSite: 'lax',
      maxAge: 10 * 60 * 1000,
      path: '/',
    });

    return res.redirect(302, authorizeUrl);
  }

  @Public()
  @Get('callback')
  @ApiOperation({ summary: 'Auth0 social OAuth callback; sets rs_session or redirects to link/finish' })
  async handleWebCallback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') error: string | undefined,
    @Query('error_description') errorDescription: string | undefined,
    @Req() req: Request,
    @Res() res: Response
  ) {
    const codeVerifier = req.cookies?.[SOCIAL_PKCE_COOKIE_NAME] as
      | string
      | undefined;
    res.clearCookie(SOCIAL_PKCE_COOKIE_NAME, { path: '/' });

    const redirectUrl = await this.socialAuthService.handleWebCallback({
      code,
      state,
      error,
      errorDescription,
      codeVerifier,
      req,
      res,
    });
    return res.redirect(302, redirectUrl);
  }

  @Public()
  @Post('native')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  @ApiOperation({ summary: 'Exchange native Google ID token or Apple auth code for Rendasua session' })
  async handleNativeSocial(
    @Body() dto: NativeSocialAuthDto,
    @Platform() platform: ClientPlatform
  ) {
    return this.socialAuthService.handleNativeSocial(dto, platform || 'mobile');
  }

  @Public()
  @Post('mobile/start')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  startMobileBrowserSocial(@Body() dto: MobileBrowserSocialStartDto) {
    return this.socialAuthService.startMobileBrowserSocial(dto);
  }

  @Public()
  @Post('mobile/complete')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  completeMobileBrowserSocial(@Body() dto: MobileBrowserSocialCompleteDto) {
    return this.socialAuthService.completeMobileBrowserSocial(dto);
  }

  @Public()
  @Post('mobile/refresh')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  refreshMobileBrowserSocial(@Body() dto: MobileBrowserSocialRefreshDto) {
    return this.socialAuthService.refreshMobileBrowserSocial(dto);
  }

  @Public()
  @Post('link/start')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  @ApiOperation({ summary: 'Send OTP code to confirm linking a social identity to an existing account' })
  async startLink(
    @Body() dto: SocialLinkStartDto,
    @Req() req: Request
  ) {
    return this.socialAuthService.startLinkVerification(dto, req.ip);
  }

  @Public()
  @Post('link/confirm')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  @ApiOperation({ summary: 'Verify OTP code, link social identity, and sign the user in' })
  async confirmLink(
    @Body() dto: SocialLinkConfirmDto,
    @Platform() platform: ClientPlatform,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response
  ) {
    return this.socialAuthService.confirmLinkVerification(
      dto,
      platform || 'web',
      req,
      res
    );
  }

  @Public()
  @Post('finish')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  @ApiOperation({ summary: 'Complete social sign-up (name, country, persona, terms; no phone asked)' })
  async finishSignup(
    @Body() dto: SocialFinishSignupDto,
    @Platform() platform: ClientPlatform,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response
  ) {
    return this.socialAuthService.finishSocialSignup(
      dto,
      platform || 'web',
      req,
      res
    );
  }
}
