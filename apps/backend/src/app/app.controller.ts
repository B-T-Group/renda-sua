import {
  Body,
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Inject,
  Post,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { WINSTON_MODULE_PROVIDER } from 'nest-winston';
import { Logger } from 'winston';
import { LockoutService } from '../auth/lockout.service';
import { Public } from '../auth/public.decorator';
import { SessionStoreService } from '../auth/session-store.service';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import type { PersonaId } from '../users/persona.types';
import { isPersonaId } from '../users/persona.types';
import { AppService, type MobileVersionPolicyDto } from './app.service';

type HealthHasura = { status: string; latencyMs?: number };
type HealthRedis = { status: string };

@ApiTags('app')
@Controller()
export class AppController {
  constructor(
    private readonly appService: AppService,
    private readonly hasuraSystemService: HasuraSystemService,
    private readonly lockout: LockoutService,
    private readonly sessionStore: SessionStoreService,
    @Inject(WINSTON_MODULE_PROVIDER) private readonly logger: Logger
  ) {}

  @Public()
  @Get('health')
  async getHealth(@Res({ passthrough: true }) res: Response): Promise<{
    status: string;
    timestamp: string;
    hasura?: HealthHasura;
    redis?: HealthRedis;
  }> {
    const base = this.appService.getHealth();
    const hasura = await this.checkHasuraHealth();
    const redis = this.checkRedisHealth();
    if (hasura.status === 'down' || redis.status === 'down') {
      res.status(HttpStatus.SERVICE_UNAVAILABLE);
      return { status: 'unhealthy', timestamp: base.timestamp, hasura, redis };
    }
    return { ...base, hasura, redis };
  }

  @Public()
  @Get('app/version-policy')
  @ApiOperation({
    summary:
      'Mobile store update policy (min / recommended semver for soft or force prompts)',
  })
  @ApiResponse({
    status: 200,
    description: 'Version floors; null fields mean no prompt for that tier',
    schema: {
      type: 'object',
      properties: {
        minVersion: { type: 'string', nullable: true, example: '1.0.10' },
        recommendedVersion: {
          type: 'string',
          nullable: true,
          example: '1.0.12',
        },
      },
    },
  })
  getMobileVersionPolicy(): MobileVersionPolicyDto {
    return this.appService.getMobileVersionPolicy();
  }

  private async checkHasuraHealth(): Promise<HealthHasura> {
    const start = Date.now();
    const queryPromise = this.hasuraSystemService.executeQuery(
      'query Health { user_types(limit: 1) { id } }',
      {}
    );
    // Swallow late rejection if the timeout wins the race.
    void queryPromise.catch(() => undefined);
    try {
      await Promise.race([
        queryPromise,
        this.rejectAfterMs(1500, 'Hasura health check timed out'),
      ]);
      return { status: 'up', latencyMs: Date.now() - start };
    } catch (err) {
      this.logger.warn('Health check: Hasura unreachable', {
        error: err instanceof Error ? err.message : String(err),
      });
      return { status: 'down' };
    }
  }

  private rejectAfterMs(ms: number, message: string): Promise<never> {
    return new Promise((_, reject) => {
      setTimeout(() => reject(new Error(message)), ms);
    });
  }

  private checkRedisHealth(): HealthRedis {
    if (!this.requiresRedisHealth()) return { status: 'skipped' };
    if (this.lockout.isStoreReady() && this.sessionStore.isStoreReady()) {
      return { status: 'up' };
    }
    this.logger.warn('Health check: Redis not ready');
    return { status: 'down' };
  }

  private requiresRedisHealth(): boolean {
    return (process.env.NODE_ENV || 'development') === 'production';
  }

  @Public()
  @Get('metrics')
  getMetrics(): string {
    const uptimeSeconds = process.uptime();
    return [
      '# HELP app_uptime_seconds Application uptime in seconds',
      '# TYPE app_uptime_seconds gauge',
      `app_uptime_seconds ${uptimeSeconds}`,
    ].join('\n');
  }

  @Get()
  getHello(): string {


    return this.appService.getHello();
  }

  @Get('user_types')
  async getUserTypes() {
    try {
      const query = `
        query GetUserTypes {
          user_types {
            id
            comment
          }
        }
      `;

      const result = await this.hasuraSystemService.executeQuery(query);
      return {
        success: true,
        user_types: result.user_types,
      };
    } catch (error: any) {
      throw new HttpException(
        {
          success: false,
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  @Get('vehicle_types')
  async getVehicleTypes() {
    try {
      const query = `
        query GetVehicleTypes {
          vehicle_types {
            id
            comment
          }
        }
      `;

      const result = await this.hasuraSystemService.executeQuery(query);
      return {
        success: true,
        vehicle_types: result.vehicle_types,
      };
    } catch (error: any) {
      throw new HttpException(
        {
          success: false,
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  @Post('test-user')
  async createTestUser(
    @Body()
    userData: {
      first_name: string;
      last_name: string;
      /** @deprecated use `personas` */
      user_type_id?: string;
      personas?: PersonaId[];
      profile: {
        vehicle_type_id?: string;
        name?: string;
        main_interest?: 'sell_items' | 'rent_items' | 'both';
      };
    }
  ) {
    try {
      const email = `test-${Date.now()}@example.com`;
      let personas: PersonaId[] = [];
      if (userData.personas?.length) {
        personas = [...new Set(userData.personas)].filter(isPersonaId);
      } else if (userData.user_type_id && isPersonaId(userData.user_type_id)) {
        personas = [userData.user_type_id];
      }
      if (personas.length === 0) {
        throw new Error('personas or user_type_id is required');
      }
      if (personas.includes('business') && !userData.profile?.name?.trim()) {
        throw new Error('business name is required when business is in personas');
      }
      const inserted = await this.hasuraSystemService.insertUserWithPersonas({
        email,
        first_name: userData.first_name,
        last_name: userData.last_name,
        phone_number: null,
        email_verified: false,
        personas,
        vehicle_type_id: userData.profile?.vehicle_type_id,
        business_name:
          userData.profile?.name?.trim() ||
          `${userData.first_name}'s Business`,
        main_interest: userData.profile?.main_interest ?? 'sell_items',
      });
      return { success: true, ...inserted };
    } catch (error: any) {
      throw new HttpException(
        {
          success: false,
          error: error.message,
        },
        HttpStatus.BAD_REQUEST
      );
    }
  }

  @Get('test-error')
  testError(): void {
    this.logger.warn(
      'GET /test-error endpoint called - testing error logging',
      {
        service: 'AppController',
        method: 'testError',
        endpoint: '/test-error',
        timestamp: new Date().toISOString(),
      }
    );

    this.appService.logError();
  }
}
