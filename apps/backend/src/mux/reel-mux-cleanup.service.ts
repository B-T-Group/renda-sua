import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { MuxApiService } from './mux-api.service';

export interface ReelMuxCleanupRow {
  id: string;
  reel_id: string | null;
  mux_asset_id: string;
  reason: string;
  status: string;
  attempts: number;
  max_attempts: number;
  next_retry_at: string;
}

const MAX_BACKOFF_MINUTES = 360;

@Injectable()
export class ReelMuxCleanupService {
  private readonly logger = new Logger(ReelMuxCleanupService.name);

  constructor(
    private readonly hasura: HasuraSystemService,
    private readonly muxApi: MuxApiService
  ) {}

  /**
   * Enqueues a Mux asset for deletion and performs an immediate best-effort
   * deletion attempt so temporary/orphaned assets don't linger until the next cron tick.
   */
  async enqueue(
    muxAssetId: string,
    reason: string,
    reelId?: string | null
  ): Promise<void> {
    const trimmed = muxAssetId?.trim();
    if (!trimmed) return;

    const existing = await this.findPendingByAssetId(trimmed);
    let row = existing;
    if (!row) {
      row = await this.insertCleanupRow(trimmed, reason, reelId ?? null);
    }
    if (!row || !this.muxApi.isConfigured()) return;

    await this.attemptDeleteRow(row);
  }

  @Cron('*/10 * * * *')
  async processPending(limit = 50): Promise<{
    processed: number;
    deleted: number;
    failed: number;
  }> {
    if (!this.muxApi.isConfigured()) {
      return { processed: 0, deleted: 0, failed: 0 };
    }

    const now = new Date().toISOString();
    const result = await this.hasura.executeQuery<{
      reel_mux_cleanup: ReelMuxCleanupRow[];
    }>(
      `query($now:timestamptz!,$limit:Int!){
        reel_mux_cleanup(
          where:{status:{_eq:"pending"},next_retry_at:{_lte:$now}}
          order_by:{next_retry_at:asc}
          limit:$limit
        ){
          id reel_id mux_asset_id reason status attempts max_attempts next_retry_at
        }
      }`,
      { now, limit }
    );

    const rows = result.reel_mux_cleanup ?? [];
    let deleted = 0;
    let failed = 0;
    for (const row of rows) {
      const ok = await this.attemptDeleteRow(row);
      if (ok) deleted += 1;
      else failed += 1;
    }

    return { processed: rows.length, deleted, failed };
  }

  private async attemptDeleteRow(row: ReelMuxCleanupRow): Promise<boolean> {
    const now = new Date();
    const nowIso = now.toISOString();
    try {
      await this.muxApi.deleteAsset(row.mux_asset_id);
      await this.hasura.executeMutation(
        `mutation($id:uuid!,$now:timestamptz!,$attempts:Int!){
          update_reel_mux_cleanup_by_pk(
            pk_columns:{id:$id}
            _set:{
              status:"completed"
              attempts:$attempts
              last_error:null
              completed_at:$now
              updated_at:$now
            }
          ){id}
        }`,
        { id: row.id, now: nowIso, attempts: row.attempts + 1 }
      );
      return true;
    } catch (error: any) {
      const nextAttempts = row.attempts + 1;
      const exhausted = nextAttempts >= row.max_attempts;
      const backoffMinutes = Math.min(
        Math.pow(2, nextAttempts),
        MAX_BACKOFF_MINUTES
      );
      const nextRetryIso = new Date(
        now.getTime() + backoffMinutes * 60_000
      ).toISOString();
      const message = String(error?.message || 'Mux asset delete failed').slice(
        0,
        500
      );

      this.logger.warn(
        `Mux cleanup failed for asset ${row.mux_asset_id} (attempt ${nextAttempts}/${row.max_attempts}): ${message}`
      );

      await this.hasura.executeMutation(
        `mutation($id:uuid!,$status:String!,$attempts:Int!,$err:String!,$nextRetry:timestamptz!,$now:timestamptz!){
          update_reel_mux_cleanup_by_pk(
            pk_columns:{id:$id}
            _set:{
              status:$status
              attempts:$attempts
              last_error:$err
              next_retry_at:$nextRetry
              updated_at:$now
            }
          ){id}
        }`,
        {
          id: row.id,
          status: exhausted ? 'failed' : 'pending',
          attempts: nextAttempts,
          err: message,
          nextRetry: nextRetryIso,
          now: nowIso,
        }
      );
      return false;
    }
  }

  private async findPendingByAssetId(
    muxAssetId: string
  ): Promise<ReelMuxCleanupRow | null> {
    const result = await this.hasura.executeQuery<{
      reel_mux_cleanup: ReelMuxCleanupRow[];
    }>(
      `query($assetId:String!){
        reel_mux_cleanup(
          where:{mux_asset_id:{_eq:$assetId},status:{_eq:"pending"}}
          limit:1
        ){
          id reel_id mux_asset_id reason status attempts max_attempts next_retry_at
        }
      }`,
      { assetId: muxAssetId }
    );
    return result.reel_mux_cleanup?.[0] ?? null;
  }

  private async insertCleanupRow(
    muxAssetId: string,
    reason: string,
    reelId: string | null
  ): Promise<ReelMuxCleanupRow | null> {
    try {
      const result = await this.hasura.executeMutation<{
        insert_reel_mux_cleanup_one: ReelMuxCleanupRow | null;
      }>(
        `mutation($object:reel_mux_cleanup_insert_input!){
          insert_reel_mux_cleanup_one(object:$object){
            id reel_id mux_asset_id reason status attempts max_attempts next_retry_at
          }
        }`,
        {
          object: {
            reel_id: reelId,
            mux_asset_id: muxAssetId,
            reason,
            status: 'pending',
          },
        }
      );
      return result.insert_reel_mux_cleanup_one ?? null;
    } catch (error: any) {
      // Handle race with unique partial index on pending mux_asset_id
      const existing = await this.findPendingByAssetId(muxAssetId);
      if (existing) return existing;
      this.logger.error(
        `Failed to enqueue Mux cleanup for ${muxAssetId}: ${error?.message}`
      );
      return null;
    }
  }
}
