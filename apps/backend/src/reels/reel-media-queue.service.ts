import { SendMessageCommand, SQSClient } from '@aws-sdk/client-sqs';
import {
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AwsService } from '../aws/aws.service';
import type { Configuration } from '../config/configuration';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { MuxApiService } from '../mux/mux-api.service';
import { ReelMuxCleanupService } from '../mux/reel-mux-cleanup.service';

@Injectable()
export class ReelMediaQueueService {
  private readonly client: SQSClient;

  constructor(
    private readonly config: ConfigService<Configuration>,
    @Optional() private readonly muxApi?: MuxApiService,
    @Optional() private readonly aws?: AwsService,
    @Optional() private readonly hasura?: HasuraSystemService,
    @Optional() private readonly muxCleanup?: ReelMuxCleanupService
  ) {
    const region = this.config.get('aws')?.region || 'ca-central-1';
    this.client = new SQSClient({ region });
  }

  async enqueue(
    reelId: string,
    sourceS3Key: string,
    sourceKind: 'merchant' | 'ai' = 'merchant'
  ): Promise<void> {
    if (this.muxApi?.isConfigured()) {
      await this.enqueueMuxIngest(reelId, sourceS3Key);
      return;
    }

    const queueUrl = this.config.get('reels')?.mediaQueueUrl;
    if (!queueUrl)
      throw new ServiceUnavailableException(
        'Reel media queue is not configured'
      );
    try {
      await this.client.send(
        new SendMessageCommand({
          QueueUrl: queueUrl,
          MessageBody: JSON.stringify({ reelId, sourceS3Key, sourceKind }),
          MessageGroupId: reelId,
        })
      );
    } catch (error: any) {
      throw new ServiceUnavailableException(
        error?.message || 'Failed to queue reel media'
      );
    }
  }

  private async enqueueMuxIngest(
    reelId: string,
    sourceS3Key: string
  ): Promise<void> {
    const bucketName = this.config.get('reels')?.bucketName;
    if (!bucketName || !this.aws || !this.muxApi) {
      throw new ServiceUnavailableException(
        'Reels S3 bucket is not configured for Mux ingest'
      );
    }

    const previousAssetId = await this.loadExistingMuxAssetId(reelId);
    const signed = await this.aws.generatePresignedDownloadUrl({
      bucketName,
      key: sourceS3Key,
      expiresIn: 3600,
    });

    const asset = await this.muxApi.createAssetFromUrl({
      url: signed.url,
      passthrough: { reelId, stage: 'ingest' },
    });

    if (this.hasura) {
      await this.hasura.executeMutation(
        `mutation($id:uuid!,$assetId:String!,$now:timestamptz!){
          update_reels_by_pk(
            pk_columns:{id:$id}
            _set:{
              mux_asset_id:$assetId
              processing_status:processing
              updated_at:$now
            }
          ){id}
        }`,
        { id: reelId, assetId: asset.id, now: new Date().toISOString() }
      );
    }

    if (previousAssetId && previousAssetId !== asset.id && this.muxCleanup) {
      await this.muxCleanup.enqueue(previousAssetId, 'asset_replaced', reelId);
    }
  }

  private async loadExistingMuxAssetId(
    reelId: string
  ): Promise<string | null> {
    if (!this.hasura) return null;
    try {
      const result = await this.hasura.executeQuery<{
        reels_by_pk: { mux_asset_id: string | null } | null;
      }>(`query($id:uuid!){reels_by_pk(id:$id){mux_asset_id}}`, { id: reelId });
      return result.reels_by_pk?.mux_asset_id ?? null;
    } catch {
      return null;
    }
  }
}
