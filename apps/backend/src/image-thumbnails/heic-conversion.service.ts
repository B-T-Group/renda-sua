import { GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import sharp from 'sharp';
import { AwsService } from '../aws/aws.service';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { THUMBNAIL_MAX_SOURCE_BYTES } from './image-thumbnails.types';
import { convertHeicToJpeg, isHeicBuffer } from './heic-convert.util';
import { ownPhotoUrl } from './photo-quality-scorer';

const GET_IMAGE = `
  query PhotoImageForConversion($id: uuid!) {
    item_images_by_pk(id: $id) { id image_url s3_key business_id original_image_url format }
  }
`;

/** Replaces the file only if it is still the one we read, so a concurrent replacement wins. */
const REPLACE_IMAGE = `
  mutation ReplaceHeicItemImage($id: uuid!, $oldUrl: String!, $set: item_images_set_input!) {
    update_item_images(where: { id: { _eq: $id }, image_url: { _eq: $oldUrl } }, _set: $set) {
      affected_rows
    }
  }
`;

export interface HeicConversionResult {
  status: 'converted' | 'not_heic' | 'skipped' | 'failed';
  url?: string;
  from?: string;
}

interface ImageRow {
  id: string; image_url: string; s3_key: string | null; business_id: string | null;
  original_image_url: string | null; format: string | null;
}

/**
 * Converts stored HEIC/HEIF item photos to JPEG (approved 2026-12-29). The JPEG is written to a new
 * key, then item_images is repointed, which re-queues scoring and thumbnails through existing triggers.
 * The original HEIC stays in S3 and is kept in original_image_url when that is empty.
 */
@Injectable()
export class HeicConversionService {
  private readonly logger = new Logger(HeicConversionService.name);

  constructor(private readonly hasura: HasuraSystemService, private readonly aws: AwsService) {}

  bucket(): string {
    return this.aws.getDefaultBucketName() || process.env.S3_BUCKET_NAME || 'rendasua-uploads';
  }

  private keyFromUrl(raw: string): string | null {
    const url = ownPhotoUrl(raw, this.bucket()) ?? ownPhotoUrl(raw, 'rendasua-uploads');
    if (!url) return null;
    try {
      return decodeURIComponent(new URL(url).pathname.replace(/^\//, '')) || null;
    } catch {
      return null;
    }
  }

  async readBytes(url: string): Promise<Buffer | null> {
    const key = this.keyFromUrl(url);
    if (!key) return null;
    const res = await this.aws.getS3Client().send(new GetObjectCommand({ Bucket: this.bucket(), Key: key }));
    const bytes = await res.Body?.transformToByteArray();
    if (!bytes || bytes.length > THUMBNAIL_MAX_SOURCE_BYTES) return null;
    return Buffer.from(bytes);
  }

  /** Converts the image if its stored bytes are HEIC. Never throws. */
  async convertIfHeic(imageId: string, expectedUrl?: string): Promise<HeicConversionResult> {
    try {
      const row = (await this.hasura.executeQuery<{ item_images_by_pk: ImageRow | null }>(GET_IMAGE, { id: imageId })).item_images_by_pk;
      if (!row || (expectedUrl && row.image_url !== expectedUrl)) return { status: 'skipped' };
      const bytes = await this.readBytes(row.image_url);
      if (!bytes) return { status: 'skipped' };
      if (!isHeicBuffer(bytes)) return { status: 'not_heic' };
      const jpeg = await convertHeicToJpeg(bytes);
      if (!jpeg) return { status: 'not_heic' };
      const meta = await sharp(jpeg).metadata();
      const oldKey = row.s3_key || this.keyFromUrl(row.image_url) || '';
      const dir = oldKey.includes('/') ? oldKey.slice(0, oldKey.lastIndexOf('/') + 1)
        : row.business_id ? 'businesses/' + row.business_id + '/images/' : 'images/';
      const key = dir + 'heic-jpeg-' + randomUUID() + '.jpg';
      const bucket = this.bucket();
      await this.aws.getS3Client().send(new PutObjectCommand({
        Bucket: bucket, Key: key, Body: jpeg, ContentType: 'image/jpeg',
      }));
      const host = new URL(ownPhotoUrl(row.image_url, bucket) ?? ownPhotoUrl(row.image_url, 'rendasua-uploads') ?? row.image_url).host;
      const url = 'https://' + host + '/' + key;
      const set: Record<string, unknown> = {
        image_url: url, s3_key: key, format: 'jpeg', file_size: jpeg.length,
        width: meta.width ?? null, height: meta.height ?? null,
      };
      if (!row.original_image_url) set.original_image_url = row.image_url;
      const res = await this.hasura.executeMutation<{ update_item_images: { affected_rows: number } }>(
        REPLACE_IMAGE, { id: row.id, oldUrl: row.image_url, set });
      if (!res.update_item_images?.affected_rows) return { status: 'skipped' };
      this.logger.log('Converted HEIC item image ' + row.id + ' to JPEG');
      return { status: 'converted', url, from: row.image_url };
    } catch (e: any) {
      this.logger.warn('HEIC conversion failed for ' + imageId + ': ' + (e?.message ?? e));
      return { status: 'failed' };
    }
  }
}
