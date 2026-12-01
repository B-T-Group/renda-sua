UPDATE application_configurations
SET
  string_value = 'gpt-image-2',
  description = 'Model used for AI product-photo cleanup (Images Edits API). Default is gpt-image-2. Legacy gpt-image-1 / gpt-image-1.5 / gpt-image-1-mini values are remapped in the backend because OpenAI no longer serves them on our org.',
  allowed_values = ARRAY['gpt-image-2'],
  updated_at = NOW()
WHERE config_key = 'openai_image_cleanup_model';
