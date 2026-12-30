-- Business Home likes for today / last 7 days: likes of a business's items in a time window.
CREATE INDEX IF NOT EXISTS idx_user_item_likes_item_created
  ON public.user_item_likes (item_id, created_at);
