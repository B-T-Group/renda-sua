import { PutObjectCommand } from '@aws-sdk/client-s3';
import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import sharp from 'sharp';
import { AwsService } from '../aws/aws.service';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { convertHeicToJpeg, isHeicBuffer } from './heic-convert.util';
import { ImageThumbnailsService } from './image-thumbnails.service';
import { ownPhotoUrl, type PhotoJob, type PhotoNormalizer } from './photo-quality-scorer';

export const GET_IMAGE_FOR_CONVERSION = `
  query PhotoImageForConversion($id: uuid!) {
    item_images_by_pk(id: $id) { id image_url business_id original_image_url }
  }
`;

/** Replaces the file only if it is still the one we read, so a concurrent replacement wins. */
export const REPLACE_HEIC_IMAGE = `
  mutation ReplaceHeicItemImage($id: uuid!, $oldUrl: String!, $set: item_images_set_input!) {
    update_item_images(where: { id: { _eq: $id }, image_url: { _eq: $oldUrl } }, _set: $set) {
      affected_rows
    }
  }
`;

interface ImageRow { id: string; image_url: string; business_id: string | null; original_image_url: string | null }

/**
 * Rewrites stored HEIC/HEIF item photos as JPEG (approved 2026-12-29). The JPEG goes to a new key
 * and item_images is repointed. The HEIC object stays in S3; its url is kept in
 * catalog_photo_scores.converted_from_url.
 */
@Injectable()
export class HeicConversionService {
  private readonly logger = new Logger(HeicConversionService.name);

  constructor(
    private readonly hasura: HasuraSystemService,
    private readonly aws: AwsService,
    private readonly thumbnails: ImageThumbnailsService
  ) {}

  readonly normalize: PhotoNormalizer = async (job: PhotoJob, bytes: Buffer) => {
    if (!isHeicBuffer(bytes)) return null;
    const jpeg = await convertHeicToJpeg(bytes);
    if (!jpeg) return null;
    try {
      const url = await this.replace(job, jpeg);
      return url ? { bytes: jpeg, url } : { bytes: jpeg };
    } catch (e: any) {
      // Still score the decoded pixels; the stored file is left as it was.
      this.logger.warn(`HEIC write-back failed for ${job.id}: ${e?.message ?? e}`);
      return { bytes: jpeg };
    }
  };

  private async replace(job: PhotoJob, jpeg: Buffer): Promise<string | null> {
    const bucket = this.aws.getDefaultBucketName() || process.env.S3_BUCKET_NAME || 'rendasua-uploads';
    const source = ownPhotoUrl(job.url, bucket);
    if (!source) return null;
    const row = (await this.hasura.executeQuery<{ item_images_by_pk: ImageRow | null }>(GET_IMAGE_FOR_CONVERSION, { id: job.id })).item_images_by_pk;
    if (!row || row.image_url !== job.url) return null;
    const meta = await sharp(jpeg).metadata();
    // The folder comes from the owning business, never from client-supplied paths.
    const dir = row.business_id ? `businesses/${row.business_id}/images/` : 'images/';
    const key = `${dir}heic-${randomUUID()}.jpg`;
    await this.aws.getS3Client().send(new PutObjectCommand({
      Bucket: bucket, Key: key, Body: jpeg, ContentType: 'image/jpeg',
      CacheControl: 'public, max-age=31536000, immutable',
    }));
    const url = `https://${new URL(source).host}/${key}`;
    const set: Record<string, unknown> = {
      image_url: url, s3_key: key, format: 'jpeg', file_size: jpeg.length,
      width: meta.width ?? null, height: meta.height ?? null,
      thumbnail_status: 'pending', thumbnail: null, thumbnail_s3_key: null, thumbnail_error: null, thumbnail_attempts: 0,
    };
    // Cleanup and revert read the "original" version, so that must be the JPEG too.
    if (!row.original_image_url || row.original_image_url === row.image_url) {
      set.original_image_url = url;
      set.original_s3_key = key;
    }
    const res = await this.hasura.executeMutation<{ update_item_images: { affected_rows: number } }>(
      REPLACE_HEIC_IMAGE, { id: row.id, oldUrl: row.image_url, set });
    if (!res.update_item_images?.affected_rows) return null;
    this.logger.log(`Converted HEIC item image ${row.id} to JPEG`);
    void this.thumbnails.enqueueGeneration('item_image', row.id);
    return url;
  }
}
