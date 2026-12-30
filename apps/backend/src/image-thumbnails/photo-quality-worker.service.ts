import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { AwsService } from '../aws/aws.service';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { HeicConversionService } from './heic-conversion.service';
import { convertHeicToJpeg } from './heic-convert.util';
import { photoQueue, photoRecordRow, scoreBatch, scorePhoto, type PhotoJob, type PhotoResult } from './photo-quality-scorer';

const BATCH = 20;
const BACKOFF_MS = 5 * 60_000;

/** Scores newly uploaded and replaced item photos shortly after they are saved. */
@Injectable()
export class PhotoQualityWorkerService {
  private readonly logger = new Logger(PhotoQualityWorkerService.name);
  private running = false;
  private retryAt = 0;

  constructor(
    private readonly hasura: HasuraSystemService,
    private readonly aws: AwsService,
    private readonly heic: HeicConversionService
  ) {}

  @Cron('*/30 * * * * *', { disabled: process.env.NODE_ENV === 'test' })
  async scheduled(): Promise<void> {
    await this.tick();
  }

  async tick(now = Date.now(), score?: typeof scorePhoto): Promise<number> {
    if (this.running || now < this.retryAt) return 0;
    this.running = true;
    try {
      const queue = photoQueue((q, v) => this.hasura.executeMutation(q, v));
      const bucket = this.aws.getDefaultBucketName() || process.env.S3_BUCKET_NAME || 'rendasua-uploads';
      const jobs: PhotoJob[] = (await queue({ op: 'claim', limit: BATCH })).rows;
      if (!jobs.length) return 0;
      const kept: PhotoJob[] = [];
      for (const job of jobs) {
        // HEIC photos are rewritten as JPEG first; the URL change re-queues the new file for scoring.
        const conv = this.heic ? await this.heic.convertIfHeic(job.id, job.url) : { status: 'not_heic' as const };
        if (conv.status !== 'converted') kept.push(job);
      }
      if (!kept.length) return 0;
      const rows: PhotoResult[] = await scoreBatch(
        kept,
        (j) => (score ? score(j, bucket) : scorePhoto(j, bucket, fetch, convertHeicToJpeg)),
        2
      );
      return (await queue({ op: 'record', rows: rows.map(photoRecordRow) })).recorded;
    } catch (e: any) {
      this.retryAt = now + BACKOFF_MS;
      this.logger.warn(`Photo quality scoring paused: ${e?.message ?? e}`);
      return 0;
    } finally {
      this.running = false;
    }
  }
}
