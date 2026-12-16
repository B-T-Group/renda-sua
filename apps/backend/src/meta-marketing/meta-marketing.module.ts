import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Configuration, MetaMarketingConfig } from '../config/configuration';
import { GraphMetaMarketingClient } from './graph-meta-marketing.client';
import { META_MARKETING_CLIENT, type MetaMarketingClient } from './meta-marketing.types';
import { StubMetaMarketingClient } from './stub-meta-marketing.client';

export function hasMetaMarketingCredentials(config?: Partial<MetaMarketingConfig> | null): boolean {
  return Boolean(config?.accessToken?.trim() && config?.adAccountId?.trim() && config?.pageId?.trim());
}

/** Real client only when the token, ad account and Page are all configured; stub otherwise. */
export function createMetaMarketingClient(config?: MetaMarketingConfig | null): MetaMarketingClient {
  const underTest = process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID !== undefined;
  if (config && hasMetaMarketingCredentials(config) && !underTest) {
    return new GraphMetaMarketingClient(config);
  }
  return new StubMetaMarketingClient();
}

@Module({
  providers: [
    {
      provide: META_MARKETING_CLIENT,
      inject: [ConfigService],
      useFactory: (configService: ConfigService<Configuration>) => {
        const client = createMetaMarketingClient(configService.get('metaMarketing', { infer: true }));
        new Logger('MetaMarketingModule').log(`Meta Marketing client: ${client.kind}`);
        return client;
      },
    },
  ],
  exports: [META_MARKETING_CLIENT],
})
export class MetaMarketingModule {}
