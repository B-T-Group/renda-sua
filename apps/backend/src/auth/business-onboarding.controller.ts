import {
  Body,
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { HasuraUserService } from '../hasura/hasura-user.service';
import { BusinessOnboardingService } from './business-onboarding.service';
import {
  SaveBusinessOnboardingActivitiesDto,
  SaveBusinessOnboardingAddressDto,
  SaveBusinessOnboardingNameDto,
} from './dto/business-onboarding.dto';
import { ReqContext } from './req-context.decorator';
import type { RequestContext } from './request-context';

@ApiTags('business-onboarding')
@ApiBearerAuth()
@Controller('businesses/me/onboarding')
export class BusinessOnboardingController {
  constructor(
    private readonly businessOnboardingService: BusinessOnboardingService,
    private readonly hasuraUserService: HasuraUserService
  ) {}

  private async resolveUserId(ctx: RequestContext): Promise<string> {
    if (ctx?.userId) return ctx.userId;
    const user = await this.hasuraUserService.getUser();
    if (!user?.id) {
      throw new HttpException(
        { success: false, error: 'Authentication required' },
        HttpStatus.UNAUTHORIZED
      );
    }
    return user.id;
  }

  @Get('status')
  @ApiOperation({
    summary: 'Get authenticated business onboarding status and next step',
  })
  async getStatus(@ReqContext() ctx: RequestContext) {
    const userId = await this.resolveUserId(ctx);
    return this.businessOnboardingService.getStatus(userId);
  }

  @Post('activities')
  @ApiOperation({
    summary: 'Step 1: Save business activities (creates business record if needed)',
  })
  async saveActivities(
    @ReqContext() ctx: RequestContext,
    @Body() dto: SaveBusinessOnboardingActivitiesDto
  ) {
    const userId = await this.resolveUserId(ctx);
    return this.businessOnboardingService.saveActivities(userId, dto);
  }

  @Post('name')
  @ApiOperation({
    summary: 'Step 2: Save business name',
  })
  async saveName(
    @ReqContext() ctx: RequestContext,
    @Body() dto: SaveBusinessOnboardingNameDto
  ) {
    const userId = await this.resolveUserId(ctx);
    return this.businessOnboardingService.saveName(userId, dto);
  }

  @Post('address')
  @ApiOperation({
    summary:
      'Step 3: Save store address and provision business_location(s) (1 or 2 for dual activity)',
  })
  async saveAddress(
    @ReqContext() ctx: RequestContext,
    @Body() dto: SaveBusinessOnboardingAddressDto
  ) {
    const userId = await this.resolveUserId(ctx);
    return this.businessOnboardingService.saveAddress(userId, dto);
  }
}
