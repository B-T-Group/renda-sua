import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from './public.decorator';
import { ReqContext } from './req-context.decorator';
import type { RequestContext } from './request-context';
import { CurrentUser } from './user.decorator';
import { SaveSignupDraftDto } from './dto/signup-draft.dto';
import { SignupDraftService } from './signup-draft.service';

@ApiTags('auth')
@Controller('auth/signup-drafts')
export class SignupDraftController {
  constructor(private readonly signupDraftService: SignupDraftService) {}

  @Public()
  @Post()
  @HttpCode(HttpStatus.OK)
  @Throttle({ short: { limit: 30, ttl: 60000 } })
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  @ApiOperation({
    summary: 'Create or update a server-side signup draft (opaque id, 24 h TTL)',
  })
  @ApiResponse({ status: 200, description: 'Draft stored' })
  async saveDraft(@Body() body: SaveSignupDraftDto) {
    const result = await this.signupDraftService.saveDraft(body);
    return {
      success: true,
      draftId: result.draftId,
      expiresAt: result.expiresAt,
    };
  }

  @Public()
  @Get(':id')
  @Throttle({ short: { limit: 30, ttl: 60000 } })
  @ApiOperation({ summary: 'Read a server-side signup draft by opaque id' })
  @ApiResponse({ status: 200, description: 'Draft found' })
  @ApiResponse({ status: 404, description: 'Draft not found or expired' })
  async getDraft(@Param('id') id: string) {
    const draft = await this.signupDraftService.getDraft(id);
    if (!draft || draft.completedUserId) {
      return { success: false, found: false };
    }
    return {
      success: true,
      found: true,
      draft: {
        id: draft.id,
        persona: draft.persona,
        country: draft.country,
        language: draft.language,
        activities: draft.activities,
        businessName: draft.businessName,
        storeLocation: draft.storeLocation,
        agentFocus: draft.agentFocus,
        referralCode: draft.referralCode,
        acceptedTerms: draft.acceptedTerms,
        updatedAt: draft.updatedAt,
      },
    };
  }

  @Public()
  @Delete(':id')
  @Throttle({ short: { limit: 30, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a server-side signup draft (Start over)' })
  async deleteDraft(@Param('id') id: string) {
    await this.signupDraftService.deleteDraft(id);
    return { success: true };
  }

  @Post(':id/apply')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Apply business details from a signup draft to the signed-in user after login confirmation',
  })
  async applyDraft(
    @Param('id') id: string,
    @ReqContext() ctx: RequestContext,
    @CurrentUser() auth0User?: { sub?: string }
  ) {
    const userId = ctx.userId;
    if (!userId) {
      return { success: false, error: 'Not authenticated' };
    }
    return this.signupDraftService.applyBusinessDraftToUser(
      userId,
      id,
      auth0User?.sub
    );
  }
}
