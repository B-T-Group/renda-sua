export type ReviewPhoto = {
  id: string;
  job_id: string;
  kind?: 'ai' | 'rembg' | null;
  original_image_url: string;
  original_thumbnail_url: string | null;
  cleaned_image_url: string | null;
  status: string;
  confidence_tier?: 'high' | 'medium' | 'low' | null;
  changes?: string[] | null;
  looks_right: boolean;
  retry_token_cost: number;
};

export type ReviewQueueSection = 'ready' | 'in_progress' | 'needs_attention';

export type ReviewQueueEntry = {
  item_id: string;
  name: string;
  moderation_status: string;
  thumbnail_url: string | null;
  section: ReviewQueueSection;
  waiting_on_photo_review: boolean;
  photos: {
    job_id: string;
    job_status: string;
    ready: ReviewPhoto[];
    failed: ReviewPhoto[];
    in_progress_count: number;
    total_count: number;
  } | null;
  proposal: {
    has_title: boolean;
    has_description: boolean;
    has_price: boolean;
  } | null;
  updated_at: string;
};

export type ReviewQueueResponse = {
  items: ReviewQueueEntry[];
  counts: {
    total: number;
    ready: number;
    in_progress: number;
    needs_attention: number;
  };
  looks_right_result_ids: string[];
  ready_photo_count: number;
  has_more: boolean;
};
