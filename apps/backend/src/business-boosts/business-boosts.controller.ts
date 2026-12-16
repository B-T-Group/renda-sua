import {
  Body,
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../auth/auth.guard';
import { HasuraUserService } from '../hasura/hasura-user.service';
import { BusinessBoostsService } from './business-boosts.service';
import { CreateBusinessBoostDto } from './dto/create-business-boost.dto';

/**
 * Boost ads for businesses (backend only for now; no app screen yet).
 * Nothing here talks to Meta or takes money: drafts and quotes only.
 */
@ApiTags('business-boosts')
@Controller('business-boosts')
@UseGuards(AuthGuard)
@ApiBearerAuth()
export class BusinessBoostsController {
  constructor(
    private readonly boosts: BusinessBoostsService,
    private readonly hasuraUserService: HasuraUserService
  ) {}

  @Get('packages')
  @ApiOperation({ summary: 'Boost packages: ad budget, Rendasua fee and total in the business currency' })
  async packages() {
    const { businessId } = await this.requireBusiness();
    return { success: true, data: await this.boosts.listPackagesForBusiness(businessId) };
  }

  @Post()
  @ApiOperation({ summary: 'Create a boost draft for one of the business locations' })
  async create(@Body() dto: CreateBusinessBoostDto) {
    const { businessId, userId } = await this.requireBusiness();
    return { success: true, data: await this.boosts.createDraft({ businessId, userId, dto }) };
  }

  @Get()
  @ApiOperation({ summary: 'List the business boosts, newest first' })
  async list(@Query('limit') limit?: string, @Query('offset') offset?: string) {
    const { businessId } = await this.requireBusiness();
    return {
      success: true,
      data: await this.boosts.listForBusiness(businessId, Number(limit) || 20, Number(offset) || 0),
    };
  }

  @Get(':id')
  @ApiOperation({ summary: 'One boost of the business' })
  async get(@Param('id') id: string) {
    const { businessId } = await this.requireBusiness();
    return { success: true, data: await this.boosts.getForBusiness(businessId, id) };
  }

  private async requireBusiness(): Promise<{ businessId: string; userId: string }> {
    const user = await this.hasuraUserService.getUser();
    if (!user?.business?.id) {
      throw new HttpException({ success: false, error: 'User has no business' }, HttpStatus.FORBIDDEN);
    }
    return { businessId: user.business.id as string, userId: user.id as string };
  }
}
