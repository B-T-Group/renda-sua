import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Configuration } from '../config/configuration';
import {
  MUX_CLIP_END_SECONDS,
  serializeMuxPassthrough,
  type MuxPassthrough,
} from './mux.util';

export interface MuxAssetPlaybackId {
  id: string;
  policy: 'public' | 'signed' | string;
}

export interface MuxAssetTrack {
  type: 'video' | 'audio' | 'text' | string;
  max_width?: number;
  max_height?: number;
  duration?: number;
}

export interface MuxAssetResponse {
  id: string;
  status?: string;
  playback_ids?: MuxAssetPlaybackId[];
  duration?: number;
  passthrough?: string;
  tracks?: MuxAssetTrack[];
}

const MUX_API_BASE = 'https://api.mux.com';

@Injectable()
export class MuxApiService {
  private readonly logger = new Logger(MuxApiService.name);

  constructor(private readonly config: ConfigService<Configuration>) {}

  isConfigured(): boolean {
    const mux = this.config.get('mux');
    return Boolean(mux?.tokenId && mux?.tokenSecret);
  }

  private getAuthHeader(): string {
    const mux = this.config.get('mux');
    if (!mux?.tokenId || !mux?.tokenSecret) {
      throw new ServiceUnavailableException(
        'Mux Video credentials (MUX_TOKEN_ID / MUX_TOKEN_SECRET) are not configured'
      );
    }
    const token = Buffer.from(
      `${mux.tokenId}:${mux.tokenSecret}`,
      'utf8'
    ).toString('base64');
    return `Basic ${token}`;
  }

  async createAssetFromUrl(input: {
    url: string;
    passthrough: MuxPassthrough;
  }): Promise<MuxAssetResponse> {
    const body = {
      input: [{ url: input.url }],
      playback_policy: ['public'],
      video_quality: 'basic',
      passthrough: serializeMuxPassthrough(input.passthrough),
    };
    return this.postAsset(body);
  }

  async createClippedAsset(input: {
    sourceAssetId: string;
    endTimeSeconds?: number;
    passthrough: MuxPassthrough;
  }): Promise<MuxAssetResponse> {
    const endTime = input.endTimeSeconds ?? MUX_CLIP_END_SECONDS;
    const body = {
      input: [
        {
          url: `mux://assets/${input.sourceAssetId}`,
          start_time: 0,
          end_time: endTime,
        },
      ],
      playback_policy: ['public'],
      video_quality: 'basic',
      passthrough: serializeMuxPassthrough(input.passthrough),
    };
    return this.postAsset(body);
  }

  async deleteAsset(assetId: string): Promise<'deleted' | 'not_found'> {
    const response = await fetch(
      `${MUX_API_BASE}/video/v1/assets/${encodeURIComponent(assetId)}`,
      {
        method: 'DELETE',
        headers: {
          Authorization: this.getAuthHeader(),
        },
      }
    );

    if (response.status === 204 || response.status === 200) {
      return 'deleted';
    }
    if (response.status === 404) {
      return 'not_found';
    }

    const detail = await this.safeReadText(response);
    throw new Error(
      `Mux delete asset ${assetId} failed with HTTP ${response.status}: ${detail}`
    );
  }

  private async postAsset(
    payload: Record<string, unknown>
  ): Promise<MuxAssetResponse> {
    const response = await fetch(`${MUX_API_BASE}/video/v1/assets`, {
      method: 'POST',
      headers: {
        Authorization: this.getAuthHeader(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const detail = await this.safeReadText(response);
      this.logger.error(
        `Mux create asset failed with HTTP ${response.status}: ${detail}`
      );
      throw new ServiceUnavailableException(
        `Mux create asset failed (HTTP ${response.status})`
      );
    }

    const json = (await response.json()) as { data?: MuxAssetResponse };
    if (!json.data?.id) {
      throw new ServiceUnavailableException(
        'Mux create asset returned an empty asset ID'
      );
    }
    return json.data;
  }

  private async safeReadText(response: Response): Promise<string> {
    try {
      return (await response.text()).slice(0, 500);
    } catch {
      return '';
    }
  }
}
