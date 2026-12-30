import {
  BadRequestException,
  Controller,
  Get,
  Query,
  UseInterceptors,
} from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Public } from '../../auth/public.decorator';
import { ClientPriceInterceptor } from '../client-price.interceptor';
import {
  MerchantPreviewService,
  type MerchantPreviewItem,
} from './merchant-preview.service';

@ApiTags('Inventory Items')
@Controller('merchant-preview')
@UseInterceptors(ClientPriceInterceptor)
export class MerchantPreviewController {
  constructor(private readonly preview: MerchantPreviewService) {}

  @Public()
  @Get('items')
  @ApiOperation({
    summary:
      'Automatically selected high-quality items for the For Business page',
  })
  @ApiQuery({ name: 'country_code', required: false, type: String })
  async items(
    @Query('country_code') country?: unknown
  ): Promise<{ success: true; data: { items: MerchantPreviewItem[] } }> {
    if (
      country !== undefined &&
      (typeof country !== 'string' || !/^[A-Za-z]{2}$/.test(country))
    ) {
      throw new BadRequestException(
        'country_code must be a two-letter country code'
      );
    }
    const items = await this.preview.getPreview(country as string | undefined);
    return { success: true, data: { items } };
  }
}
