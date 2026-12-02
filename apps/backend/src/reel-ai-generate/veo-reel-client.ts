import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import type { Configuration } from '../config/configuration';
import { VideoGenerationError } from './video-generation/video-generation.error';
import type { VideoGenerationErrorCategory } from './video-generation/video-generation.types';

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';
/** Omni accepts up to 6 reference images; keep product reels concise. */
export const VEO_MAX_REFERENCE_IMAGES = 3;

export interface VeoImageInput {
  imageBase64: string;
  mimeType: string;
}

export interface StartVeoVideoParams {
  model: string;
  prompt: string;
  images: VeoImageInput[];
  aspectRatio: string;
  resolution: string;
  durationSeconds: number;
  personGeneration: 'dont_allow' | 'allow_adult';
}

export interface VeoOperationStatus {
  name: string;
  done: boolean;
  error?: { message?: string };
  videoUri?: string | null;
}

type InteractionStep = {
  type?: string;
  content?: Array<{ type?: string; uri?: string; data?: string; text?: string }>;
};

type InteractionResponse = {
  id?: string;
  status?: string;
  error?: { message?: string };
  steps?: InteractionStep[];
};

/**
 * Google reel video client via Gemini Interactions (Omni Flash).
 * Veo predictLongRunning preview models were shut down Oct 2026.
 */
@Injectable()
export class VeoReelClient {
  private readonly logger = new Logger(VeoReelClient.name);

  constructor(private readonly config: ConfigService<Configuration>) {}

  async startImageToVideo(params: StartVeoVideoParams): Promise<string> {
    if (!params.images.length) {
      throw new VideoGenerationError({
        message: 'Add at least one product photo before generating an AI reel',
        category: 'INVALID_REQUEST',
        provider: 'google',
      });
    }
    try {
      return await this.createBackgroundInteraction(params);
    } catch (error: any) {
      throw this.toVideoError(error);
    }
  }

  async getOperation(operationName: string): Promise<VeoOperationStatus> {
    try {
      return this.mapInteractionStatus(
        operationName,
        await this.fetchInteraction(operationName)
      );
    } catch (error: any) {
      throw this.toVideoError(error);
    }
  }

  async downloadVideo(videoUri: string): Promise<Buffer> {
    const apiKey = this.requireApiKey();
    try {
      const response = await axios.get<ArrayBuffer>(videoUri, {
        headers: { 'x-goog-api-key': apiKey },
        responseType: 'arraybuffer',
        timeout: 120_000,
        maxRedirects: 5,
      });
      return Buffer.from(response.data);
    } catch (error: any) {
      throw this.toVideoError(error);
    }
  }

  private async createBackgroundInteraction(
    params: StartVeoVideoParams
  ): Promise<string> {
    const response = await axios.post<InteractionResponse>(
      `${GEMINI_BASE}/interactions`,
      this.buildInteractionBody(params),
      this.authJsonHeaders(180_000)
    );
    const id = response.data?.id?.trim();
    if (!id) {
      throw new VideoGenerationError({
        message: 'Omni did not return an interaction id',
        category: 'UNKNOWN_PROVIDER_ERROR',
        provider: 'google',
      });
    }
    return id;
  }

  private async fetchInteraction(
    interactionId: string
  ): Promise<InteractionResponse> {
    const response = await axios.get<InteractionResponse>(
      `${GEMINI_BASE}/interactions/${encodeURIComponent(interactionId)}`,
      {
        headers: { 'x-goog-api-key': this.requireApiKey() },
        timeout: 60_000,
      }
    );
    return response.data;
  }

  private mapInteractionStatus(
    name: string,
    data: InteractionResponse
  ): VeoOperationStatus {
    const status = (data.status || '').toLowerCase();
    if (status === 'in_progress' || status === 'queued' || status === 'pending') {
      return { name, done: false };
    }
    if (status === 'failed' || status === 'cancelled') {
      return {
        name,
        done: true,
        error: {
          message:
            data.error?.message?.trim() ||
            `Omni interaction ${status || 'failed'}`,
        },
      };
    }
    const videoUri = this.extractVideoUri(data);
    if (!videoUri) {
      return {
        name,
        done: true,
        error: { message: 'Omni generation returned no video' },
      };
    }
    return { name, done: true, videoUri };
  }

  private extractVideoUri(data: InteractionResponse): string | null {
    for (const step of data.steps || []) {
      for (const item of step.content || []) {
        if (item?.type === 'video' && item.uri?.trim()) {
          return item.uri.trim();
        }
      }
    }
    return null;
  }

  private buildInteractionBody(params: StartVeoVideoParams) {
    const images = params.images.slice(0, VEO_MAX_REFERENCE_IMAGES).map((img) => ({
      type: 'image' as const,
      data: img.imageBase64,
      mime_type: img.mimeType,
    }));
    return {
      model: params.model,
      store: true,
      background: true,
      input: [
        ...images,
        { type: 'text' as const, text: params.prompt },
      ],
      response_format: {
        type: 'video',
        delivery: 'uri',
        aspect_ratio: params.aspectRatio,
        resolution: params.resolution,
        duration: `${params.durationSeconds}s`,
      },
      generation_config: {
        video_config: { task: 'image_to_video' },
      },
    };
  }

  private authJsonHeaders(timeoutMs: number) {
    return {
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': this.requireApiKey(),
      },
      timeout: timeoutMs,
    };
  }

  private toVideoError(error: any): VideoGenerationError {
    if (error instanceof VideoGenerationError) return error;
    if (!axios.isAxiosError(error)) {
      return new VideoGenerationError({
        message: error instanceof Error ? error.message : String(error),
        category: 'UNKNOWN_PROVIDER_ERROR',
        provider: 'google',
      });
    }
    const status = error.response?.status;
    const googleMessage = this.googleErrorMessage(error.response?.data);
    if (googleMessage) {
      this.logger.error(`Omni request failed: ${googleMessage}`);
    }
    const category = this.categoryForStatus(status, googleMessage);
    return new VideoGenerationError({
      message: googleMessage || this.defaultMessageForCategory(category),
      category,
      provider: 'google',
      httpStatus: status,
    });
  }

  private categoryForStatus(
    status: number | undefined,
    message?: string
  ): VideoGenerationErrorCategory {
    const lower = message?.toLowerCase() ?? '';
    if (status === 401 || status === 403) return 'AUTHENTICATION_ERROR';
    if (status === 402 || lower.includes('billing') || lower.includes('credit')) {
      return 'QUOTA_EXCEEDED';
    }
    if (status === 429) {
      if (lower.includes('quota') || lower.includes('resource_exhausted')) {
        return 'QUOTA_EXCEEDED';
      }
      return 'RATE_LIMITED';
    }
    if (status === 408 || lower.includes('timeout')) return 'TIMEOUT';
    if (status && status >= 500) return 'PROVIDER_UNAVAILABLE';
    if (status === 400) {
      if (lower.includes('not supported') || lower.includes('unsupported')) {
        return 'UNSUPPORTED_CONFIGURATION';
      }
      return 'INVALID_REQUEST';
    }
    if (status && status >= 400 && status < 500) return 'INVALID_REQUEST';
    return 'UNKNOWN_PROVIDER_ERROR';
  }

  private defaultMessageForCategory(
    category: VideoGenerationErrorCategory
  ): string {
    if (category === 'RATE_LIMITED' || category === 'QUOTA_EXCEEDED') {
      return 'AI reel generation is busy. Please try again shortly.';
    }
    if (
      category === 'INVALID_REQUEST' ||
      category === 'UNSUPPORTED_CONFIGURATION'
    ) {
      return 'Could not start AI reel generation. Try a different product photo.';
    }
    return 'AI video generation is temporarily unavailable. Please try again.';
  }

  private googleErrorMessage(data: unknown): string | undefined {
    if (!data || typeof data !== 'object') return undefined;
    const message = (data as { error?: { message?: string } }).error?.message;
    return message?.trim() || undefined;
  }

  private requireApiKey(): string {
    const key = this.config.get('gemini')?.apiKey?.trim();
    if (!key) {
      this.logger.error('GEMINI_API_KEY is not configured');
      throw new VideoGenerationError({
        message: 'Gemini API key is not configured',
        category: 'AUTHENTICATION_ERROR',
        provider: 'google',
      });
    }
    return key;
  }
}
