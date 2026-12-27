import { Injectable, Logger } from '@nestjs/common';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import {
  MUX_CLIP_END_SECONDS,
  MUX_MAX_DIRECT_DURATION_SECONDS,
  MUX_MAX_UPLOAD_DURATION_SECONDS,
  buildMuxPlaybackUrl,
  buildMuxThumbnailUrl,
  parseMuxPassthrough,
  type MuxPassthrough,
} from '../mux/mux.util';
import {
  MuxApiService,
  type MuxAssetPlaybackId,
  type MuxAssetTrack,
} from '../mux/mux-api.service';
import { ReelMuxCleanupService } from '../mux/reel-mux-cleanup.service';
import { ReelMerchantNotifyService } from '../notifications/reel-merchant-notify.service';
import { ReelAiReviewService } from '../reel-ai-review/reel-ai-review.service';

export interface MuxWebhookEvent {
  type: string;
  id?: string;
  data?: {
    id?: string;
    passthrough?: string;
    duration?: number;
    playback_ids?: MuxAssetPlaybackId[];
    tracks?: MuxAssetTrack[];
    max_width?: number;
    max_height?: number;
    errors?: {
      type?: string;
      messages?: string[];
    };
  };
}

interface ReelWebhookRow {
  id: string;
  generation_source: string | null;
  platform_sponsored: boolean;
  processing_status: string | null;
  moderation_status: string | null;
  mux_asset_id: string | null;
  mux_playback_id: string | null;
  mux_source_asset_id: string | null;
  video_provider: string | null;
  deleted_at: string | null;
}

export interface MuxWebhookHandleResult {
  handled: boolean;
  action: string;
  reelId?: string;
  assetId?: string;
}

@Injectable()
export class MuxWebhookService {
  private readonly logger = new Logger(MuxWebhookService.name);

  constructor(
    private readonly hasura: HasuraSystemService,
    private readonly muxApi: MuxApiService,
    private readonly cleanup: ReelMuxCleanupService,
    private readonly aiReview: ReelAiReviewService,
    private readonly merchantNotify: ReelMerchantNotifyService
  ) {}

  async handleEvent(event: MuxWebhookEvent): Promise<MuxWebhookHandleResult> {
    const type = event?.type;
    if (type === 'video.asset.ready') {
      return this.handleAssetReady(event);
    }
    if (type === 'video.asset.errored') {
      return this.handleAssetErrored(event);
    }
    if (type === 'video.asset.deleted') {
      return {
        handled: true,
        action: 'asset_deleted_ack',
        assetId: event?.data?.id,
      };
    }
    return { handled: false, action: 'ignored_event_type' };
  }

  private async handleAssetReady(
    event: MuxWebhookEvent
  ): Promise<MuxWebhookHandleResult> {
    const data = event.data;
    const assetId = data?.id?.trim();
    const passthrough = parseMuxPassthrough(data?.passthrough);
    if (!assetId || !passthrough) {
      return { handled: false, action: 'ignored_missing_passthrough' };
    }

    const reel = await this.loadReel(passthrough.reelId);
    if (!reel || reel.deleted_at) {
      await this.cleanup.enqueue(assetId, 'reel_deleted', passthrough.reelId);
      return {
        handled: true,
        action: 'cleaned_up_deleted_reel',
        reelId: passthrough.reelId,
        assetId,
      };
    }

    const staleReady = await this.ignoreOrRetryStaleReady(
      reel,
      assetId,
      passthrough
    );
    if (staleReady) return staleReady;

    const playbackId = this.extractPublicPlaybackId(data?.playback_ids);
    if (!playbackId) {
      this.logger.warn(
        `Mux video.asset.ready for reel ${reel.id} asset ${assetId} has no public playback_id`
      );
      return {
        handled: false,
        action: 'missing_playback_id',
        reelId: reel.id,
        assetId,
      };
    }

    // Idempotency guard for webhook redelivery
    if (
      reel.video_provider === 'mux' &&
      reel.mux_asset_id === assetId &&
      reel.mux_playback_id === playbackId &&
      reel.processing_status === 'ready'
    ) {
      return {
        handled: true,
        action: 'idempotent_noop',
        reelId: reel.id,
        assetId,
      };
    }

    const durationSec =
      typeof data?.duration === 'number' && Number.isFinite(data.duration)
        ? data.duration
        : null;
    const durationMs =
      durationSec != null ? Math.round(durationSec * 1000) : null;
    const { width, height } = this.extractDimensions(data);

    if (passthrough.stage === 'backfill') {
      return this.finalizeBackfill(reel, {
        assetId,
        playbackId,
        durationMs,
        width,
        height,
      });
    }

    if (passthrough.stage === 'ingest') {
      if (
        durationSec != null &&
        durationSec > MUX_MAX_UPLOAD_DURATION_SECONDS
      ) {
        return this.rejectTooLong(reel.id, assetId, durationSec);
      }
      if (
        durationSec != null &&
        durationSec > MUX_MAX_DIRECT_DURATION_SECONDS
      ) {
        if (reel.mux_source_asset_id === assetId) {
          return {
            handled: true,
            action: 'clip_already_triggered',
            reelId: reel.id,
            assetId: reel.mux_asset_id ?? assetId,
          };
        }
        return this.triggerClip(reel.id, assetId);
      }
      return this.finalizeNewReel(reel, {
        assetId,
        playbackId,
        durationMs,
        width,
        height,
      });
    }

    // stage === 'clip'
    const finalized = await this.finalizeNewReel(reel, {
      assetId,
      playbackId,
      durationMs,
      width,
      height,
    });
    const sourceAssetId = passthrough.sourceAssetId || reel.mux_source_asset_id;
    if (sourceAssetId && sourceAssetId !== assetId) {
      await this.cleanup.enqueue(
        sourceAssetId,
        'source_clip_replaced',
        reel.id
      );
    }
    return { ...finalized, action: 'clip_finalized' };
  }

  private async handleAssetErrored(
    event: MuxWebhookEvent
  ): Promise<MuxWebhookHandleResult> {
    const data = event.data;
    const assetId = data?.id?.trim();
    const passthrough = parseMuxPassthrough(data?.passthrough);
    if (!passthrough) {
      return { handled: false, action: 'ignored_missing_passthrough' };
    }

    const errorMsg =
      data?.errors?.messages?.filter(Boolean).join('; ') ||
      'Mux video transcoding failed';

    if (assetId) {
      await this.cleanup.enqueue(assetId, 'asset_errored', passthrough.reelId);
    }

    // Never unpublish or mark failed a live CloudFront reel during backfill
    if (passthrough.stage === 'backfill') {
      this.logger.warn(
        `Mux backfill asset ${assetId ?? 'unknown'} errored for reel ${passthrough.reelId}: ${errorMsg}`
      );
      return {
        handled: true,
        action: 'backfill_errored_preserved_cloudfront',
        reelId: passthrough.reelId,
        assetId,
      };
    }

    const reel = await this.loadReel(passthrough.reelId);
    if (!reel || reel.deleted_at) {
      return {
        handled: true,
        action: 'ignored_deleted_reel_error',
        reelId: passthrough.reelId,
        assetId,
      };
    }

    const staleError = this.ignoreOrRetryStaleError(reel, assetId, passthrough);
    if (staleError) return staleError;

    if (passthrough.stage === 'clip' && passthrough.sourceAssetId) {
      await this.cleanup.enqueue(
        passthrough.sourceAssetId,
        'asset_errored',
        passthrough.reelId
      );
    }

    await this.markReelFailed(passthrough.reelId, errorMsg);
    void this.merchantNotify.notifyFailed(passthrough.reelId);

    return {
      handled: true,
      action: 'marked_failed',
      reelId: passthrough.reelId,
      assetId,
    };
  }

  private async ignoreOrRetryStaleReady(
    reel: ReelWebhookRow,
    assetId: string,
    passthrough: MuxPassthrough
  ): Promise<MuxWebhookHandleResult | null> {
    if (!this.isStaleWebhookAsset(reel, assetId, passthrough)) return null;
    if (this.isTerminalProcessing(reel.processing_status)) {
      await this.cleanup.enqueue(assetId, 'stale_webhook_asset', reel.id);
      return {
        handled: true,
        action: 'ignored_stale_asset',
        reelId: reel.id,
        assetId,
      };
    }
    throw new Error(
      `Mux asset ${assetId} is not current for reel ${reel.id}; retry`
    );
  }

  private ignoreOrRetryStaleError(
    reel: ReelWebhookRow,
    assetId: string | undefined,
    passthrough: MuxPassthrough
  ): MuxWebhookHandleResult | null {
    if (!assetId || !this.isStaleWebhookAsset(reel, assetId, passthrough)) {
      return null;
    }
    if (this.isTerminalProcessing(reel.processing_status)) {
      return {
        handled: true,
        action: 'ignored_stale_asset',
        reelId: reel.id,
        assetId,
      };
    }
    throw new Error(
      `Mux asset ${assetId} is not current for reel ${reel.id}; retry`
    );
  }

  private isStaleWebhookAsset(
    reel: ReelWebhookRow,
    assetId: string,
    passthrough: MuxPassthrough
  ): boolean {
    if (!reel.mux_asset_id || reel.mux_asset_id === assetId) return false;
    if (
      passthrough.stage === 'ingest' &&
      reel.mux_source_asset_id === assetId
    ) {
      return false;
    }
    if (passthrough.stage === 'clip') {
      const sourceId = passthrough.sourceAssetId || reel.mux_source_asset_id;
      if (
        sourceId &&
        (reel.mux_asset_id === sourceId || reel.mux_source_asset_id === sourceId)
      ) {
        return false;
      }
    }
    return true;
  }

  private isTerminalProcessing(status: string | null): boolean {
    return status === 'ready' || status === 'failed';
  }

  private async markReelFailed(reelId: string, errorMsg: string): Promise<void> {
    const now = new Date().toISOString();
    await this.hasura.executeMutation(
      `mutation($id:uuid!,$err:String!,$now:timestamptz!){
        update_reels_by_pk(
          pk_columns:{id:$id}
          _set:{
            processing_status:failed
            processing_error:$err
            updated_at:$now
          }
        ){id}
      }`,
      { id: reelId, err: errorMsg.slice(0, 500), now }
    );
  }

  private async triggerClip(
    reelId: string,
    sourceAssetId: string
  ): Promise<MuxWebhookHandleResult> {
    const now = new Date().toISOString();
    const clipped = await this.muxApi.createClippedAsset({
      sourceAssetId,
      endTimeSeconds: MUX_CLIP_END_SECONDS,
      passthrough: {
        reelId,
        stage: 'clip',
        sourceAssetId,
      },
    });

    await this.hasura.executeMutation(
      `mutation($id:uuid!,$sourceAssetId:String!,$clippedAssetId:String!,$now:timestamptz!){
        update_reels_by_pk(
          pk_columns:{id:$id}
          _set:{
            mux_source_asset_id:$sourceAssetId
            mux_asset_id:$clippedAssetId
            processing_status:processing
            updated_at:$now
          }
        ){id}
      }`,
      {
        id: reelId,
        sourceAssetId,
        clippedAssetId: clipped.id,
        now,
      }
    );

    return {
      handled: true,
      action: 'clip_triggered',
      reelId,
      assetId: clipped.id,
    };
  }

  private async rejectTooLong(
    reelId: string,
    assetId: string,
    durationSec: number
  ): Promise<MuxWebhookHandleResult> {
    const now = new Date().toISOString();
    const message = `Video duration (${Math.round(durationSec)}s) exceeds maximum allowed length of 120 seconds`;
    await this.hasura.executeMutation(
      `mutation($id:uuid!,$err:String!,$now:timestamptz!){
        update_reels_by_pk(
          pk_columns:{id:$id}
          _set:{
            processing_status:failed
            processing_error:$err
            processing_error_category:"validation"
            updated_at:$now
          }
        ){id}
      }`,
      { id: reelId, err: message, now }
    );
    await this.cleanup.enqueue(assetId, 'duration_exceeded', reelId);
    void this.merchantNotify.notifyFailed(reelId);

    return {
      handled: true,
      action: 'rejected_duration_exceeded',
      reelId,
      assetId,
    };
  }

  private async finalizeBackfill(
    reel: ReelWebhookRow,
    media: {
      assetId: string;
      playbackId: string;
      durationMs: number | null;
      width: number | null;
      height: number | null;
    }
  ): Promise<MuxWebhookHandleResult> {
    const now = new Date().toISOString();
    const changes: Record<string, unknown> = {
      mux_asset_id: media.assetId,
      mux_playback_id: media.playbackId,
      video_provider: 'mux',
      video_url: buildMuxPlaybackUrl(media.playbackId),
      thumbnail_url: buildMuxThumbnailUrl(media.playbackId, {
        width: 640,
        fitMode: 'smartcrop',
      }),
      updated_at: now,
    };
    if (media.durationMs != null) changes.duration_ms = media.durationMs;
    if (media.width != null) changes.width = media.width;
    if (media.height != null) changes.height = media.height;

    await this.hasura.executeMutation(
      `mutation($id:uuid!,$changes:reels_set_input!){
        update_reels_by_pk(pk_columns:{id:$id},_set:$changes){id}
      }`,
      { id: reel.id, changes }
    );

    if (reel.mux_asset_id && reel.mux_asset_id !== media.assetId) {
      await this.cleanup.enqueue(reel.mux_asset_id, 'asset_replaced', reel.id);
    }

    return {
      handled: true,
      action: 'backfill_swapped',
      reelId: reel.id,
      assetId: media.assetId,
    };
  }

  private async finalizeNewReel(
    reel: ReelWebhookRow,
    media: {
      assetId: string;
      playbackId: string;
      durationMs: number | null;
      width: number | null;
      height: number | null;
    }
  ): Promise<MuxWebhookHandleResult> {
    const now = new Date().toISOString();
    await this.hasura.executeMutation(
      `mutation($id:uuid!,$changes:reels_set_input!){
        update_reels_by_pk(pk_columns:{id:$id},_set:$changes){id}
      }`,
      {
        id: reel.id,
        changes: {
          processing_status: 'ready',
          mux_asset_id: media.assetId,
          mux_playback_id: media.playbackId,
          video_provider: 'mux',
          video_url: buildMuxPlaybackUrl(media.playbackId),
          thumbnail_url: buildMuxThumbnailUrl(media.playbackId, {
            width: 640,
            fitMode: 'smartcrop',
          }),
          duration_ms: media.durationMs,
          width: media.width,
          height: media.height,
          processing_error: null,
          processing_error_category: null,
          updated_at: now,
        },
      }
    );

    if (reel.mux_asset_id && reel.mux_asset_id !== media.assetId) {
      await this.cleanup.enqueue(reel.mux_asset_id, 'asset_replaced', reel.id);
    }

    if (reel.generation_source === 'ai') {
      await this.tryAutoApproveAiReel(reel.id, now);
      if (reel.platform_sponsored) {
        void this.merchantNotify.notifyAutoSponsoredLive(reel.id);
      } else {
        void this.merchantNotify.notifyLive(reel.id);
      }
      return {
        handled: true,
        action: 'ai_reel_finalized',
        reelId: reel.id,
        assetId: media.assetId,
      };
    }

    await this.aiReview.requestReview(reel.id);
    void this.merchantNotify.notifyPendingReview(reel.id);

    return {
      handled: true,
      action: 'merchant_reel_finalized',
      reelId: reel.id,
      assetId: media.assetId,
    };
  }

  private async tryAutoApproveAiReel(
    reelId: string,
    now: string
  ): Promise<void> {
    await this.hasura.executeMutation(
      `mutation($id:uuid!,$now:timestamptz!,$reason:String!){
        update_reels(
          where:{
            id:{_eq:$id}
            generation_source:{_eq:ai}
            moderation_status:{_in:[pending,draft]}
          }
          _set:{
            moderation_status:approved
            moderated_at:$now
            published_at:$now
            moderation_reason:$reason
            updated_at:$now
          }
        ){affected_rows}
      }`,
      { id: reelId, now, reason: 'Auto-approved AI-generated reel' }
    );
  }

  private async loadReel(reelId: string): Promise<ReelWebhookRow | null> {
    const result = await this.hasura.executeQuery<{
      reels_by_pk: ReelWebhookRow | null;
    }>(
      `query($id:uuid!){
        reels_by_pk(id:$id){
          id generation_source platform_sponsored processing_status
          moderation_status mux_asset_id mux_playback_id mux_source_asset_id
          video_provider deleted_at
        }
      }`,
      { id: reelId }
    );
    return result.reels_by_pk;
  }

  private extractPublicPlaybackId(
    playbackIds?: MuxAssetPlaybackId[]
  ): string | null {
    if (!Array.isArray(playbackIds) || playbackIds.length === 0) return null;
    const pub = playbackIds.find((p) => p.policy === 'public' && p.id);
    return pub?.id || playbackIds[0]?.id || null;
  }

  private extractDimensions(data?: MuxWebhookEvent['data']): {
    width: number | null;
    height: number | null;
  } {
    const videoTrack = data?.tracks?.find((t) => t.type === 'video');
    const width = videoTrack?.max_width ?? data?.max_width ?? null;
    const height = videoTrack?.max_height ?? data?.max_height ?? null;
    return {
      width: typeof width === 'number' && width > 0 ? width : null,
      height: typeof height === 'number' && height > 0 ? height : null,
    };
  }
}
