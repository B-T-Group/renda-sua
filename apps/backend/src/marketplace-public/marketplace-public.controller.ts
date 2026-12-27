import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../auth/public.decorator';
import { MarketplacePublicService } from './marketplace-public.service';
import type {
  MarketplaceAgentEarningsDto,
  MarketplaceBusinessPricingDto,
  MarketplacePublicStatsDto,
} from './marketplace-public.types';

@ApiTags('marketplace')
@Controller('marketplace')
@Throttle({ short: { limit: 60, ttl: 60000 } })
export class MarketplacePublicController {
  constructor(
    private readonly marketplacePublicService: MarketplacePublicService
  ) {}

  @Public()
  @Get('public-stats')
  @ApiOperation({
    summary:
      'Public marketplace trust metrics and merchant logos for marketing pages',
  })
  @ApiResponse({
    status: 200,
    description: 'Aggregate counts and locations with logos',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        data: {
          type: 'object',
          properties: {
            clients: { type: 'number' },
            agents: { type: 'number' },
            merchants: { type: 'number' },
            products: { type: 'number' },
            cities: { type: 'number' },
            orders: { type: 'number' },
            setupMinutesMax: { type: 'number', example: 5 },
            securePaymentsPercent: { type: 'number', example: 100 },
            logos: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  name: { type: 'string' },
                  logoUrl: { type: 'string' },
                },
              },
            },
          },
        },
        message: { type: 'string' },
      },
    },
  })
  async getPublicStats(): Promise<{
    success: boolean;
    data: MarketplacePublicStatsDto;
    message: string;
  }> {
    const data = await this.marketplacePublicService.getPublicStats();
    return {
      success: true,
      data,
      message: 'Marketplace public stats retrieved successfully',
    };
  }

  @Public()
  @Get('business-pricing')
  @ApiOperation({
    summary:
      'Public business plan commissions and launch promo for a market country',
  })
  @ApiQuery({
    name: 'countryCode',
    required: false,
    description: 'ISO country code (e.g. CM, CA). Defaults to global rates.',
    example: 'CM',
  })
  @ApiResponse({
    status: 200,
    description: 'Plan commission rates and optional launch promo summary',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        data: {
          type: 'object',
          properties: {
            countryCode: { type: 'string', nullable: true, example: 'CM' },
            itemCommissionPercent: { type: 'number', example: 7 },
            restaurantCommissionPercent: { type: 'number', example: 5 },
            plans: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: {
                    type: 'string',
                    enum: ['STANDARD'],
                  },
                  commissionPercent: { type: 'number', example: 7 },
                },
              },
            },
            launchPromo: {
              type: 'object',
              nullable: true,
              properties: {
                zeroCommissionOrders: { type: 'number', example: 15 },
                identificationWindowDays: { type: 'number', example: 30 },
              },
            },
          },
        },
        message: { type: 'string' },
      },
    },
  })
  async getBusinessPricing(
    @Query('countryCode') countryCode?: string
  ): Promise<{
    success: boolean;
    data: MarketplaceBusinessPricingDto;
    message: string;
  }> {
    const data = await this.marketplacePublicService.getBusinessPricing(
      countryCode
    );
    return {
      success: true,
      data,
      message: 'Marketplace business pricing retrieved successfully',
    };
  }

  @Public()
  @Get('agent-earnings')
  @ApiOperation({
    summary:
      'Public agent delivery share and referral marketing rates for a market',
  })
  @ApiQuery({
    name: 'countryCode',
    required: false,
    description: 'ISO country code (e.g. CM, CA).',
    example: 'CM',
  })
  @ApiResponse({
    status: 200,
    description: 'High-level delivery share and referral commission percent',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        data: {
          type: 'object',
          properties: {
            countryCode: { type: 'string', nullable: true, example: 'CM' },
            currency: { type: 'string', example: 'XAF' },
            delivery: {
              type: 'object',
              properties: {
                agentShareBasePercent: { type: 'number', example: 80 },
                agentSharePerKmPercent: { type: 'number', example: 80 },
              },
            },
            referral: {
              type: 'object',
              properties: {
                currency: { type: 'string', example: 'XAF' },
                salePercent: { type: 'number', nullable: true, example: null },
                netProfitPercent: { type: 'number', example: 10 },
              },
            },
          },
        },
        message: { type: 'string' },
      },
    },
  })
  async getAgentEarnings(@Query('countryCode') countryCode?: string): Promise<{
    success: boolean;
    data: MarketplaceAgentEarningsDto;
    message: string;
  }> {
    const data = await this.marketplacePublicService.getAgentEarnings(
      countryCode
    );
    return {
      success: true,
      data,
      message: 'Marketplace agent earnings retrieved successfully',
    };
  }
}
