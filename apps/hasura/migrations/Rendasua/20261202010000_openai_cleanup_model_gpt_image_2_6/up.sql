UPDATE application_configurations
SET
  string_value = 'gpt-image-2.6-flare',
  description = 'Model used for AI product-photo cleanup (Images Edits API). Default is gpt-image-2.6-flare (OpenAI replacement for gpt-image-2, shutdown 2027-02-10). Use gpt-image-2.6-sunburst for higher-fidelity edits. Legacy gpt-image-1* / gpt-image-2 values are remapped in the backend.',
  allowed_values = ARRAY['gpt-image-2.6-flare','gpt-image-2.6-sunburst'],
  updated_at = NOW()
WHERE config_key = 'openai_image_cleanup_model';
