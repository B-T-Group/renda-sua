import { Injectable, Logger, Optional } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { AwsService } from '../aws/aws.service';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { HeicConversionService } from './heic-conversion.service';
import { photoQueue, photoRecordRow, scoreBatch, scorePhoto, type PhotoJob, type PhotoResult } from './photo-quality-scorer';

const BATCH = 20;
const BACKOFF_MS = 5 * 60_000;

/**
 * Scores newly uploaded and replaced item photos. Registration kicks it right away so the result is
 * ready when the seller reaches the review step; the cron picks up everything else.
 */
@Injectable()
export class PhotoQualityWorkerService {
  private readonly logger = new Logger(PhotoQualityWorkerService.name);
  private running = false;
  private again = false;
  private retryAt = 0;

  constructor(
    private readonly hasura: HasuraSystemService,
    private readonly aws: AwsService,
    @Optional() private readonly heic?: HeicConversionService
  ) {}

  @Cron('*/30 * * * * *', { disabled: process.env.NODE_ENV === 'test' })
  async scheduled(): Promise<void> {
    await this.tick();
  }

  /** Fire-and-forget: score queued photos now instead of waiting for the cron. */
  kick(): void {
    if (process.env.NODE_ENV === 'test') return;
    if (this.running) { this.again = true; return; }
    void this.tick();
  }

  async tick(now = Date.now(), score?: typeof scorePhoto): Promise<number> {
    if (this.running || now < this.retryAt) return 0;
    this.running = true;
    try {
      const queue = photoQueue((q, v) => this.hasura.executeMutation(q, v));
      const bucket = this.aws.getDefaultBucketName() || process.env.S3_BUCKET_NAME || 'rendasua-uploads';
      const jobs: PhotoJob[] = (await queue({ op: 'claim', limit: BATCH })).rows;
      if (!jobs.length) return 0;
      // HEIC photos are detected from their bytes and rewritten as JPEG before scoring.
      const rows: PhotoResult[] = await scoreBatch(
        jobs,
        (j) => (score ? score(j, bucket) : scorePhoto(j, bucket, fetch, this.heic?.normalize)),
        2
      );
      return (await queue({ op: 'record', rows: rows.map(photoRecordRow) })).recorded;
    } catch (e: any) {
      this.retryAt = now + BACKOFF_MS;
      this.logger.warn(`Photo quality scoring paused: ${e?.message ?? e}`);
      return 0;
    } finally {
      this.running = false;
      if (this.again) { this.again = false; this.kick(); }
    }
  }
}
