import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  Post,
  Query,
  Res,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { AuthGuard } from '../auth/auth.guard';
import { BusinessItemsAccessService } from '../business-items/business-items-access.service';
import { ReqContext } from '../auth/req-context.decorator';
import type { RequestContext } from '../auth/request-context';
import { HasuraUserService } from '../hasura/hasura-user.service';
import {
  CreateUrlImportItemsDto,
  EnrichUrlImportDto,
  ScanUrlImportDto,
} from './dto/url-import.dto';
import { UrlImportService } from './url-import.service';

@ApiTags('business-items-url-import')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('business-items/url-import')
export class UrlImportController {
  constructor(
    private readonly urlImportService: UrlImportService,
    private readonly accessService: BusinessItemsAccessService,
    private readonly hasuraUserService: HasuraUserService
  ) {}

  @Post('scan')
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ short: { limit: 10, ttl: 60000 } })
  @ApiOperation({
    summary: 'Start an async URL scan to extract up to 20 unique products',
  })
  @ApiQuery({ name: 'businessId', required: false })
  @ApiBody({ type: ScanUrlImportDto })
  @ApiResponse({ status: 202, description: 'Scan started' })
  async startScan(
    @ReqContext() ctx: RequestContext,
    @Query('businessId') businessId: string | undefined,
    @Body() body: ScanUrlImportDto,
    @Res({ passthrough: true }) res?: Response
  ) {
    const user = await this.hasuraUserService.getUser(ctx);
    const access = await this.accessService.resolveAccess(businessId);
    try {
      const data = await this.urlImportService.startScan(
        access.targetBusinessId,
        user.id,
        body
      );
      return { success: true, data };
    } catch (err) {
      if (
        err instanceof HttpException &&
        err.getStatus() === HttpStatus.TOO_MANY_REQUESTS
      ) {
        const errorBody = err.getResponse();
        if (
          typeof errorBody === 'object' &&
          errorBody !== null &&
          'retryAfterSeconds' in errorBody &&
          typeof errorBody.retryAfterSeconds === 'number'
        ) {
          res?.setHeader('Retry-After', String(errorBody.retryAfterSeconds));
        }
      }

      throw err;
    }
  }

  @Get('sessions/:sessionId')
  @ApiOperation({
    summary: 'Get URL import scan progress, extracted candidates, and duplicate flags',
  })
  @ApiParam({ name: 'sessionId', format: 'uuid' })
  @ApiQuery({ name: 'businessId', required: false })
  async getSession(
    @Param('sessionId') sessionId: string,
    @Query('businessId') businessId: string | undefined
  ) {
    const access = await this.accessService.resolveAccess(businessId);
    const session = await this.urlImportService.getSession(
      access.targetBusinessId,
      sessionId
    );
    return { success: true, data: { session } };
  }

  @Get('sessions/:sessionId/preview/:candidateId')
  @ApiOperation({
    summary: 'Server-proxied SSRF-safe preview thumbnail for an extracted candidate',
  })
  @ApiParam({ name: 'sessionId', format: 'uuid' })
  @ApiParam({ name: 'candidateId', format: 'uuid' })
  @ApiQuery({ name: 'businessId', required: false })
  async getPreviewThumbnail(
    @Param('sessionId') sessionId: string,
    @Param('candidateId') candidateId: string,
    @Query('businessId') businessId: string | undefined,
    @Res() res: Response
  ) {
    const access = await this.accessService.resolveAccess(businessId);
    const { buffer, contentType } =
      await this.urlImportService.getPreviewThumbnail(
        access.targetBusinessId,
        sessionId,
        candidateId
      );
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'private, max-age=1800');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(buffer);
  }

  @Post('sessions/:sessionId/enrich')
  @HttpCode(HttpStatus.OK)
  @Throttle({ short: { limit: 10, ttl: 60000 } })
  @ApiOperation({
    summary: 'Free AI autofill for selected URL import candidates',
  })
  @ApiParam({ name: 'sessionId', format: 'uuid' })
  @ApiQuery({ name: 'businessId', required: false })
  @ApiBody({ type: EnrichUrlImportDto })
  async enrichSelected(
    @Param('sessionId') sessionId: string,
    @Query('businessId') businessId: string | undefined,
    @Body(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      })
    )
    body: EnrichUrlImportDto
  ) {
    const access = await this.accessService.resolveAccess(businessId);
    const data = await this.urlImportService.enrichSelected(
      access.targetBusinessId,
      sessionId,
      body
    );
    return { success: true, data };
  }

  @Post('sessions/:sessionId/create')
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ short: { limit: 10, ttl: 60000 } })
  @ApiOperation({
    summary: 'Create draft items from selected URL import candidates via create-from-image',
  })
  @ApiParam({ name: 'sessionId', format: 'uuid' })
  @ApiQuery({ name: 'businessId', required: false })
  @ApiBody({ type: CreateUrlImportItemsDto })
  async startCreate(
    @ReqContext() ctx: RequestContext,
    @Param('sessionId') sessionId: string,
    @Query('businessId') businessId: string | undefined,
    @Body() body: CreateUrlImportItemsDto
  ) {
    const user = await this.hasuraUserService.getUser(ctx);
    const access = await this.accessService.resolveAccess(businessId);
    const data = await this.urlImportService.startCreate(
      access.targetBusinessId,
      sessionId,
      body,
      user?.preferred_language ?? 'en'
    );
    return { success: true, data };
  }

  @Get('sessions/:sessionId/create-status')
  @ApiOperation({
    summary: 'Poll batch draft creation progress and per-item outcomes',
  })
  @ApiParam({ name: 'sessionId', format: 'uuid' })
  @ApiQuery({ name: 'businessId', required: false })
  async getCreateStatus(
    @Param('sessionId') sessionId: string,
    @Query('businessId') businessId: string | undefined
  ) {
    const access = await this.accessService.resolveAccess(businessId);
    const session = await this.urlImportService.getSession(
      access.targetBusinessId,
      sessionId
    );
    return {
      success: true,
      data: {
        sessionId: session.sessionId,
        createStatus: session.createStatus,
        createProgress: session.createProgress,
        createTotalSelected: session.createTotalSelected,
        createCompletedCount: session.createCompletedCount,
        createResults: session.createResults,
        aiCleanupAvailable: false,
      },
    };
  }
}
