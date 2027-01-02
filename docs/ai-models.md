# Rendasua AI models

**Last audited:** 2026-12-26

This inventory is the starting point for the monthly AI model audit. Whenever a model, provider, or AI workload is added, changed, or removed, update this document in the same PR. After each audit, update the **Last audited** date and the audit notes, and recheck official provider documentation for deprecations, alternatives, and pricing. Do not record secrets here.

The initial audit covered the repository only. Live AWS Secrets Manager and database overrides were not checked.

## Active models and services

Paths are relative to the repository root.

| Workload / Feature | Provider | Model ID | Env / Admin Config Key | Code / Config Paths | Notes |
|---|---|---|---|---|---|
| Product descriptions, photo-to-item and rental suggestions, variants, refinements, collections | AWS Bedrock (`us-east-1`) | `amazon.nova-lite-v1:0` | `BEDROCK_CHAT_MODEL` | `apps/backend/src/config/configuration.ts`, `apps/backend/src/ai/ai.service.ts`, `apps/backend/src/ai/bedrock-luna.service.ts`, `apps/backend/src/ai/bedrock-converse.mapper.ts`, `apps/backend/.env.development`, `apps/backend/.env.production` | Default Bedrock Converse chat and vision model. System prompt caching enabled. |
| Sale item, rental, ID document, and reel AI review | AWS Bedrock | `amazon.nova-lite-v1:0` | `ITEM_AI_REVIEW_MODEL`, `RENTAL_AI_REVIEW_MODEL`, `ID_AI_REVIEW_MODEL`, `REEL_AI_REVIEW_MODEL` | `apps/backend/src/config/configuration.ts`, `apps/backend/src/item-ai-review/`, `apps/backend/src/rental-listing-ai-review/`, `apps/backend/src/id-document-ai-review/`, `apps/backend/src/reel-ai-review/`, `apps/backend/.env`, `apps/backend/.env.development`, `apps/backend/.env.production` | Each override falls back to `BEDROCK_CHAT_MODEL`, then `amazon.nova-lite-v1:0`, including the model recorded for ID document reviews. System prompt caching enabled. |
| Image quality analysis and before/after cleanup verification | AWS Bedrock | `amazon.nova-lite-v1:0` | `BEDROCK_CHAT_MODEL` | `apps/backend/src/image-validation/services/vision-analysis.service.ts`, `apps/backend/src/ai-image-cleanup/enhancement-confidence.service.ts` | Uses the shared Bedrock service; system prompt caching applies when a system prompt is present. |
| Assistant chat and WhatsApp replies | AWS Bedrock | `amazon.nova-lite-v1:0` | `ASSISTANT_MODEL` | `apps/backend/src/assistant/assistant.service.ts`, `apps/backend/src/config/configuration.ts`, `apps/backend/src/ai/bedrock-luna.service.ts` | Empty `ASSISTANT_MODEL` falls back to `BEDROCK_CHAT_MODEL`. Tool-calling requests cache the system prompt only; no checkpoint is added to `toolConfig`. |
| EN/FR translation of admin broadcast notifications | AWS Bedrock | `amazon.nova-lite-v1:0` | `BEDROCK_CHAT_MODEL` | `apps/backend/src/admin/admin-broadcast.service.ts` | Uses the shared Bedrock service with system prompt caching. |
| Restaurant menu recategorization script | AWS Bedrock | `amazon.nova-lite-v1:0` | `BEDROCK_CHAT_MODEL` | `scripts/restaurant-menu-recat/recategorize.py` | Separate manual script that calls Bedrock directly; it does not add cache checkpoints. |
| URL product import extraction & normalization | AWS Bedrock (`us-east-1`) | `amazon.nova-lite-v1:0` | `BEDROCK_CHAT_MODEL` | `apps/backend/src/url-import/url-import.service.ts`, `apps/backend/src/ai/bedrock-luna.service.ts` | Structured-first (JSON-LD, Shopify JSON, WooCommerce, OpenGraph) with Nova Lite fallback/normalization on stripped HTML; image URLs strictly whitelisted to fetched page. Up to 40 products per scan; one extraction call with a maximum of 8,000 output tokens and a 50-second timeout (previously 20 products, 2,500 tokens, 25 seconds). Compact output with short descriptions; complete products are recovered if the output is truncated. |
| URL product import autofill for selected products | AWS Bedrock (`us-east-1`) | `amazon.nova-lite-v1:0` | `BEDROCK_CHAT_MODEL` | `apps/backend/src/url-import/url-import.service.ts`, `apps/backend/src/url-import/url-import-enrichment.util.ts`, `apps/backend/src/ai/ai.service.ts`, `apps/backend/src/categories/match-item-category.ts`, `apps/backend/src/ai/bedrock-luna.service.ts` | Free for merchants; no AI credits consumed. Reuses `AiService.generateImageItemSuggestions` with the platform category tree and SSRF-safe fetched images to fill category, description, brand, weight, dimensions, color, and other product attributes. Up to 40 selected products; up to 4 concurrent calls, or 8 when more than 20 products are pending; 60-second total deadline; up to 80 attempts per session. System prompt caching applies. |
| Catalog semantic search and backfill | AWS Bedrock | `amazon.titan-embed-text-v1` | `BEDROCK_EMBEDDING_MODEL` | `apps/backend/src/config/configuration.ts`, `apps/backend/src/embeddings/item-embedding.service.ts`, `tools/embed-items/embed_items.py`, `apps/backend/.env.development`, `apps/backend/.env.production` | 1536-dimensional vectors. Semantic search is off in the committed dev and prod environment files. |
| Unsafe image moderation, including fast-path listing approval | AWS Rekognition | Managed `DetectModerationLabels` (no model ID) | `IMAGE_VALIDATION_MODERATION_PROVIDER`, `IMAGE_VALIDATION_REKOGNITION_MIN_CONFIDENCE` | `apps/backend/src/image-validation/services/rekognition-moderation.service.ts`, `apps/backend/src/item-ai-review/item-ai-listing-attestation.service.ts` | AWS-managed service. A Rekognition error prevents fast-path approval and sends the item to normal review. |
| Product photo cleanup | OpenAI | `gpt-image-2.6-flare`; optional `gpt-image-2.6-sunburst` | DB admin key `openai_image_cleanup_model` | `apps/backend/src/ai-image-cleanup/cleanup-model-routing.util.ts`, `apps/hasura/migrations/Rendasua/20261202010000_openai_cleanup_model_gpt_image_2_6/up.sql` | Flare is the default. Sunburst is intended for detailed editing. |
| Generated catalog artwork | OpenAI | `gpt-image-2.6-flare` | Fixed constant | `apps/backend/src/ai/ai.service.ts` | Fixed in code. |
| Primary AI reel generation, fast and standard tiers | Google Gemini | `gemini-omni-1.2-flash` | `VEO_REEL_MODEL`, `VEO_REEL_TIER`, `VIDEO_GENERATION_PRIMARY_PROVIDER` | `apps/backend/src/reel-ai-generate/veo-reel-model.util.ts`, `apps/backend/src/config/configuration.ts` | Primary video provider for both tiers. |
| Fallback AI reel generation | Runway | Fast: `gen4_turbo`; standard: `gen4.5` | `RUNWAY_VIDEO_MODEL_FAST`, `RUNWAY_VIDEO_MODEL_STANDARD` | `apps/backend/src/config/configuration.ts`, `apps/backend/src/reel-ai-generate/video-generation/providers/runway-video-generation.provider.ts` | Fallback video provider. |

### Nova prompt caching

`BedrockLunaService` adds one `{ cachePoint: { type: 'default' } }` after non-empty system text for Nova Lite, Nova Pro, Nova Micro, and Nova 2 Lite, including their cross-region inference profiles. Other models are sent without this checkpoint. Nova accepts checkpoints in `system` and `messages`, not in `toolConfig`. The minimum prefix is 1K tokens; shorter requests still succeed without being cached. Nova caches up to 20K tokens, with a default 5-minute lifetime. Debug logs record cache read and write token counts without prompt content. See [AWS Bedrock prompt caching](https://docs.aws.amazon.com/bedrock/latest/userguide/prompt-caching.html).

### Photo quality verdict in listing moderation

Added 2026-12-29, with no new model or call. The unified listing call (`POST /ai/image-item-suggestions`) and the post-save sale item review (`item-ai-review-v6`) also return a `photoQuality` verdict (framing, background, image kind, 0-100 rating) for up to 3 images. Output limits rose from 1400 to 2200 and from 1200 to 1800 tokens. The verdict feeds the Recommended photo score and seller tips, not the moderation decision. Code: `apps/backend/src/image-thumbnails/photo-quality-ai.util.ts`. Existing photos have not been backfilled.

Changed 2026-12-29, with no new model or call. The shared moderation rubric used by the unified listing call and the post-save sale item review (prompt `item-ai-review-v7`) now tells the model that photo advice must describe how the photo shows the product and must never ask the seller to show a price, weight, label or other text in the photo. Output limits are unchanged.

## Legacy remaps and unused settings

| Legacy value | Current behavior | Code / Config Paths |
|---|---|---|
| OpenAI `gpt-image-1`, `gpt-image-1-mini`, `gpt-image-1.5`, `gpt-image-2`, `gpt-image-2-2026-04-21`, `gpt-image-2.5-flare`, `gpt-image-2.5-sunburst` | Remapped to `gpt-image-2.6-flare`. `gpt-image-1` shut down Oct 23, 2026; `gpt-image-1.5` and `gpt-image-1-mini` shut down Dec 1, 2026; `gpt-image-2` and its snapshot shut down Feb 10, 2027. The 2.5 models have no announced shutdown but are also remapped. | `apps/backend/src/ai-image-cleanup/cleanup-model-routing.util.ts`, historical Hasura migrations |
| Google `veo-*` | Remapped to `gemini-omni-1.2-flash`. Veo 3.1 Preview shut down Oct 22, 2026. | `apps/backend/src/reel-ai-generate/veo-reel-model.util.ts`, historical Hasura migration |
| OpenAI `text-embedding-3-small` (`OPENAI_EMBEDDING_MODEL`) | Unused setting; not read by application code. | `apps/backend/.env` |
| OpenAI `gpt-4.1` | Removed from the base review settings and the ID review record fallback. OpenAI shuts this model down Jan 14, 2027. | Previously `apps/backend/.env` and `apps/backend/src/id-document-ai-review/id-document-ai-review.service.ts` |

## Offline and self-hosted models

| Workload / Feature | Provider | Model ID | Env / Admin Config Key | Code / Config Paths | Notes |
|---|---|---|---|---|---|
| Background removal | Self-hosted rembg on AWS Lambda | `u2net` | Fixed `MODEL_NAME` | `apps/cdk/src/lambda/rembg-cleanup-handler/handler.py`, `apps/cdk/src/lambda/rembg-cleanup-handler/Dockerfile`, `apps/cdk/src/lib/rendasua-infrastructure-stack.ts` | Older but still supported model. Lambda pins `rembg==2.0.57`. Newer rembg versions deprecate `U2NET_HOME` (still honored) in favor of `REMBG_HOME`. |
| Offline product taxonomy embeddings | Local Sentence Transformers | `paraphrase-multilingual-MiniLM-L12-v2` | Fixed `MODEL_NAME`, CLI `--model` | `tools/embed-product-taxonomy/embed_product_taxonomy.py` | Offline script; no deprecation listed on the model card. |

## Integrations

The backend uses `@aws-sdk/client-bedrock-runtime` and `@aws-sdk/client-rekognition`, and calls OpenAI, Google, and Runway over HTTP. Web and mobile use AI features through the backend. No active Anthropic, xAI, Stability, Replicate, fal, Comprehend, or Textract integration was found.

## Audit notes & open opportunities

As of 2026-12-26, no active default model has an announced shutdown. Nova Lite and Titan Text Embeddings v1 are Active with no scheduled end of life; both are past the minimum-availability dates on their model cards, which are not announced shutdowns. See [OpenAI deprecations](https://developers.openai.com/api/docs/deprecations), [Gemini deprecations](https://aistudio.google.com/docs/deprecations), and [Bedrock model lifecycle](https://docs.aws.amazon.com/bedrock/latest/userguide/model-lifecycle-legacy.html).

Prices below are USD as of 2026-12-26; token prices are per 1M tokens, input / output.

- **Migrate catalog embeddings to Titan v2.** `amazon.titan-embed-text-v1` costs $0.10; `amazon.titan-embed-text-v2:0` costs $0.02 (80% less). This is not a drop-in change: vectors go from 1536 to 1024 dimensions. It requires changes to `BEDROCK_EMBEDDING_MODEL`, the embedding service and utilities, and `tools/embed-items/embed_items.py`, plus a Hasura migration for vector columns and indexes, IAM updates, and a catalog re-embed. Test English, French, and cross-language searches. Prefer migrating before enabling semantic search.
- **Measure Nova Lite prompt caching savings.** Enabled. Cached input costs $0.015 versus $0.06 for normal input (75% less); cache writes were listed at $0. Savings depend on prompt length and reuse within five minutes. The assistant's system prompt includes customer-specific details near the beginning, which limits cache reuse across different customers.
- **Optional: Nova 2 Lite for ID review.** Nova Lite costs $0.06 / $0.24; `us.amazon.nova-2-lite-v1:0` costs $0.33 / $2.75. Set `ID_AI_REVIEW_MODEL` only if a comparison on real ID images shows better name extraction. Requires a cross-region inference profile and updated IAM permissions. Use the US profile for ID documents to keep data in US regions; the cheaper global profile ($0.30 / $2.50) can route worldwide.
- **Conditional: GPT-6 Luna on Bedrock.** `us.openai.gpt-6-luna` costs $0.11 / $0.55 and supports strict JSON Schema output. It needs backend changes for reasoning and schema settings, plus IAM updates. OpenAI models on Bedrock were previously blocked for this account by a Marketplace payment error (see `docs/integrations/aws/README-backend.md`); do not switch unless that is resolved. Use the US profile for ID documents, and note AWS retention of classifier-flagged content for up to 30 days.
- **Keep as is:** OpenAI image models, Google as the primary video provider, and Runway as fallback.

| Model / service | Price at last audit |
|---|---|
| Amazon Nova Lite (`us-east-1`) | $0.06 / $0.24; cached input $0.015 |
| Amazon Titan Text Embeddings v1 | $0.10 input |
| Amazon Rekognition `DetectModerationLabels` (`ca-central-1`) | $1.11 per 1,000 images for the first 1M/month; then $0.888 per 1,000 up to 5M |
| OpenAI `gpt-image-2.6-flare` and `gpt-image-2.6-sunburst` | Text input $5; image input $8; image output $30 |
| Google `gemini-omni-1.2-flash` | About $0.07/s at 720p (≈ $0.56 for an 8s reel, plus input) |
| Runway `gen4_turbo` / `gen4.5` | $0.05 / $0.12 per second |
| Local `u2net` and MiniLM | No per-request model API fee; self-hosted compute |

Sources: [AWS Bedrock pricing](https://aws.amazon.com/bedrock/pricing/), [AWS Rekognition pricing](https://aws.amazon.com/rekognition/pricing/), [OpenAI image models](https://developers.openai.com/api/docs/models/gpt-image-2.6-flare), [Gemini pricing](https://ai.google.dev/gemini-api/docs/pricing), [Runway pricing](https://docs.dev.runwayml.com/guides/pricing).
