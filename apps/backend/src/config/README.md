# Configuration Setup

This directory contains the configuration setup for the NestJS backend application using `@nestjs/config`.

## Overview

The application uses a global ConfigModule that reads configuration from environment variables and provides type-safe access to configuration values.

## Files

- `configuration.ts` - Main configuration file with type definitions and default values
- `env.example` - Template for environment variables (copy to `.env`)

## Configuration Structure

The configuration is organized into logical sections:

### App Configuration

- `port` - Application port (default: 3000)
- `nodeEnv` - Node environment (default: development)
- `logLevel` - Logging level (default: debug)

### Database Configuration

- `url` - Database connection string

### Hasura Configuration

- `endpoint` - Hasura GraphQL endpoint
- `adminSecret` - Hasura admin secret

### AWS Configuration

- `region` - AWS region
- `accessKeyId` - AWS access key ID
- `secretAccessKey` - AWS secret access key
- `s3BucketName` - S3 bucket name (optional)
- `s3BucketRegion` - S3 bucket region (optional)

### JWT Configuration

- `secret` - JWT secret key
- `expiresIn` - JWT expiration time

### CORS Configuration

- `origin` - CORS origin

### Email Configuration

- `host` - SMTP host
- `port` - SMTP port
- `user` - SMTP username
- `pass` - SMTP password

### Redis Configuration

- `host` - Redis host
- `port` - Redis port
- `password` - Redis password (optional)

### External API Configuration

- `googleMapsApiKey` - Google Maps API key (optional)
- `stripeSecretKey` - Stripe secret key (optional)
- `stripePublishableKey` - Stripe publishable key (optional)

### Meta Conversions API (CAPI)

Env vars (also loadable via AWS Secrets Manager in `main.ts`):

- `META_CAPI_ENABLED` - `true` to send events (default off)
- `META_PIXEL_ID` - Pixel / dataset id (default `2008683340063278`)
- `META_CAPI_ACCESS_TOKEN` - Conversions API access token
- `META_CAPI_API_VERSION` - Graph API version (default `v21.0`)
- `META_CAPI_TEST_EVENT_CODE` - optional Events Manager test code
- `META_MARKETING_ACCESS_TOKEN` - boost ads: system-user token (ads_management, ads_read, pages_manage_ads). Stub client when empty
- `META_AD_ACCOUNT_ID` - boost ads: CAD ad account id (digits or act_<id>; default act_1464574301829462)
- `META_BUSINESS_ID` - boost ads: Business Manager that owns the ad account (default 1509964527313046; the Page is in business 521447337351837)
- `META_PAGE_ID` - boost ads: Rendasua Facebook Page id (default 392376353968446)
- `META_INSTAGRAM_USER_ID` - boost ads: Rendasua Instagram account id (optional)
- `META_APP_SECRET` - optional; adds appsecret_proof to Marketing API calls
- `META_MARKETING_API_VERSION` - default `v23.0`
- `META_CATALOG_ID` - boost ads: Meta catalog the ads run on (fed by `/api/feeds/facebook-catalog.csv`; default 1862738311080751). The token needs catalog_management on it
- `META_APP_ID` - boost ads: Meta app id of the Rendasua app, for product deep links (default 2312235419578713)
- `META_APP_STORE_URLS` - boost ads: comma-separated Play Store and App Store URLs of the app (defaults to com.rendasua.agent and id6760085423)

When enabled, Nest fires ViewContent / AddToCart / InitiateCheckout / Purchase to Meta. Web Pixel remains for browser events; shared `event_id` / `eventID` dedupes Purchase and funnel events.

## Usage

### In Services

```typescript
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Configuration } from '../config/configuration';

@Injectable()
export class MyService {
  constructor(private readonly configService: ConfigService<Configuration>) {
    // Access typed configuration
    const appConfig = this.configService.get('app');
    const awsConfig = this.configService.get('aws');

    // Access specific values
    const port = this.configService.get('app.port');
    const region = this.configService.get('aws.region');
  }
}
```

### Environment Variables

Copy `env.example` to `.env` and fill in your values:

```bash
cp env.example .env
```

The application will load environment variables from the following files in order:

1. `.env.local`
2. `.env.development` (if NODE_ENV=development)
3. `.env.production` (if NODE_ENV=production)
4. `.env`

## Features

- **Type Safety**: Full TypeScript support with typed configuration
- **Global Access**: ConfigModule is global, accessible throughout the application
- **Environment-Specific**: Different .env files for different environments
- **Variable Expansion**: Support for variable expansion in .env files
- **Caching**: Configuration is cached for performance
- **Validation**: Type-safe access prevents runtime errors

## Security Notes

- Never commit `.env` files to version control
- Use strong, unique secrets for production
- Rotate API keys regularly
- Use environment-specific configurations
- Consider using a secrets management service for production
