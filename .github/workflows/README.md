# CI/CD Workflows

This directory contains GitHub Actions workflows for automated deployment and testing.

## Concurrency Strategy

All deployment workflows use GitHub Actions `concurrency` groups to prevent conflicting deploys:

- **Development workflows** (`main` branch): Use `cancel-in-progress: true` to cancel superseded deploys and always deploy the latest code.
- **Production workflows** (`prod` branch): Use `cancel-in-progress: false` to queue deploys, ensuring in-flight production deploys complete safely.
- Each workflow has a unique concurrency group to prevent cross-environment interference (e.g., dev deploys don't cancel prod deploys).

This prevents "deployment already in progress" errors and ensures safe, sequential deploys to each environment.

## Workflows

### 1. Deploy Backend (`deploy-backend.yml`)

**Trigger:** Push to `main` or `prod` branch with changes to backend files
**Purpose:** Deploy the NestJS backend to AWS Lightsail Container Service

**Files monitored:**

- `apps/backend/**`
- `package.json`
- `Dockerfile.backend`
- `Dockerfile.backend.prod`
- `nx.json`
- `tsconfig.base.json`

**Process:**

1. Build backend application
2. Build Docker container
3. Push to Amazon ECR
4. Deploy to Lightsail Container Service (with retry on failure)

**Concurrency Control:**

- **Development (main branch):** Only one deploy runs at a time. New deploys cancel in-progress ones (`cancel-in-progress: true`), as dev deploys can safely be superseded.
- **Production (prod branch):** Only one deploy runs at a time. New deploys queue until the current one finishes (`cancel-in-progress: false`), ensuring production deploys complete safely.
- Separate concurrency groups prevent dev/prod cross-cancellation.
- Lightsail deploy step includes retry logic (up to 3 attempts with backoff) to handle transient "deployment already in progress" errors.

### 2. Deploy CDK Infrastructure (`deploy-cdk.yml`)

**Trigger:** Push to `main` branch with changes to CDK files
**Purpose:** Deploy AWS infrastructure using CDK

**Files monitored:**

- `apps/cdk/**`
- `package.json`
- `nx.json`
- `tsconfig.base.json`

**Process:**

1. Install dependencies and AWS CDK
2. Bootstrap CDK (if needed)
3. Build CDK application
4. Synthesize CloudFormation template (development + shared Hasura stack)
5. Deploy to development environment and shared Hasura stack
6. Verify deployment

**Concurrency Control:**

- Only one dev CDK deploy runs at a time
- New deploys cancel in-progress ones (`cancel-in-progress: true`)

### 3. Deploy CDK to Production (`deploy-cdk-production.yml`)

**Trigger:** Push to `prod` branch or manual workflow dispatch
**Purpose:** Deploy CDK infrastructure to production/staging environments

**Features:**

- Manual trigger with environment selection
- Production environment protection
- Deployment plan preview
- Environment-specific deployment (production stack only; excludes shared Hasura stack)

**Concurrency Control:**

- Only one production CDK deploy runs at a time
- New deploys queue until current one finishes (`cancel-in-progress: false`)

### 4. Apply Hasura Migrations (`hasura-apply.yml`)

**Trigger:** Push to `main` or `prod` branch with changes to Hasura files
**Purpose:** Apply Hasura migrations and metadata to development or production

**Files monitored:**

- `apps/hasura/**`
- `.github/actions/apply-hasura/**`
- `.github/workflows/hasura-apply.yml`

**Process:**

1. Checkout code
2. Configure AWS credentials
3. Apply Hasura migrations and metadata using reusable action

**Concurrency Control:**

- **Development:** Only one dev Hasura apply runs at a time. New applies cancel in-progress ones (`cancel-in-progress: true`).
- **Production:** Only one production Hasura apply runs at a time. New applies queue until current one finishes (`cancel-in-progress: false`).
- Separate concurrency groups for dev/prod environments.

### 5. Deploy Mobile OTA to development (`deploy-mobile-ota-dev.yml`)

**Trigger:** `workflow_dispatch` only (no push). Runs on the ref you select, usually `main`.
**Purpose:** Publish an EAS Update for test phones that use the development build, without touching production OTAs.

**Inputs:**

- `platform`: `all` (default), `ios`, or `android`
- `message`: optional note appended to the update message

**Channel → branch:** The `development` build profile in `apps/mobile/eas.json` sets channel `development`. That channel exists on the Expo project and does not serve the `production` branch (the production channel returns `branchname="production"`; `development` returns no update). EAS links a channel to the same-named branch unless it was edited, and `package.json` `update:publish:dev` already publishes to branch `development`. This workflow publishes with `eas update --branch development`.

**Process:**

1. Checkout the dispatched ref
2. Node 22, `yarn install --frozen-lockfile`, native-deps check, `yarn test`
3. `expo/expo-github-action@v8` with `secrets.EXPO_TOKEN`
4. Export the DEV bundle environment (below) and fail if `npx expo config --type public` still contains prod API or prod Auth0 URLs
5. `eas update --branch development --platform <platform> --non-interactive`
6. Print the update group ID, runtime version, and branch in the job summary

**Bundle environment** (`MANUAL_ENV` stays `null`, so prod OTAs stay prod):

| Variable | Value | Why |
| --- | --- | --- |
| `EXPO_PUBLIC_ENV` | `dev` | `getEnv()` env switch. Selects the dev preset (API, Hasura, Auth0, Stripe test key) when Developer Options has no persisted choice. `yarn dev` / `yarn prod` already set this variable. |
| `EXPO_PUBLIC_API_URL` | `https://dev.api.rendasua.com/api` | Overrides the API in `getEnv()` and in `app.config.ts` `extra.apiUrl`. |
| `EXPO_PUBLIC_HASURA_URL` | `https://hasura-dev.rendasua.com/v1/graphql` | Overrides Hasura in `getEnv()`. Not part of the Expo public config. |
| `EXPO_PUBLIC_AUTH0_DOMAIN` | `rendasua.ca.auth0.com` | Dev Auth0 tenant. Overrides `getEnv()` and `app.config.ts` `extra.auth0Domain`. |
| `EXPO_PUBLIC_AUTH0_CLIENT_ID` | `KkXPODOPy753EuBeaFttZk148wyMkvJ4` | Dev Auth0 client. |
| `EXPO_PUBLIC_AUTH0_AUDIENCE` | `https://rendasua.ca.auth0.com/api/v2/` | Dev Auth0 audience. |

A persisted Developer Options choice still selects the env name. The three endpoint overrides above stay on DEV for this publish, so a phone left on prod does not keep the prod API, Hasura, or Auth0 tenant.

**Concurrency:** `mobile-ota-dev`, `cancel-in-progress: true`. Separate from `mobile-ota-prod`.

Production OTAs stay on `deploy-mobile-ota.yml` (push to `prod` only, branch `production`). This workflow does not modify that file.

### 6. Deploy Mobile TestFlight DEV backend (`deploy-mobile-testflight-dev.yml`)

**Trigger:** `workflow_dispatch` only, from `main` (the workflow file must be on the default branch to be dispatchable).
**Purpose:** Build an iOS store build of the current app that talks to the DEV backend, and upload it to TestFlight so the new signup and social login can be tested on a real iPhone before anything goes to prod. It uses the repository `EXPO_TOKEN` secret, the same way `deploy-mobile-native.yml` does, because EAS is not logged in on the build box.

**Profile:** `testflight-dev` in `apps/mobile/eas.json` extends `production`, sets `distribution: store`, `autoIncrement: true`, and its own channel `testflight-dev`. Nothing publishes to branch `testflight-dev`, so production OTA updates (branch `production`) never reach this build. Its `env` sets `EXPO_PUBLIC_ENV=dev` plus the DEV API, DEV Hasura, DEV Auth0 (domain, web client `KkXPODOPy753EuBeaFttZk148wyMkvJ4`, audience) and `EXPO_PUBLIC_WEB_APP_ORIGIN=https://dev-app.rendasua.com`. `EXPO_PUBLIC_ENV=dev` selects the dev preset, which carries the DEV native Auth0 client `uiLaDAksWSqilMiplYYdHyQiPY6OGtzF` used for Google/Apple sessions and the Stripe test key. The submit profile `testflight-dev` uploads to the same App Store Connect app (`ascAppId` 6760085423). Uploading to TestFlight does not submit the app for App Store review.

**Inputs:** `submit` (default true), `submit_only`, `build_id`.

To retry only the upload, set submit_only to true and pass the existing EAS build UUID in build_id; the workflow skips the build and its tests. The workflow does not set TestFlight "What to test" text, because EAS supports that only on the Enterprise plan.

**Guard:** before building, the job exports the public Expo config and fails if it still contains `prod.api.rendasua.com` or the prod Auth0 tenant, and checks the profile channel and `EXPO_PUBLIC_ENV`.

**Marker:** when the app runs on the dev preset, the menu screens show the API host (`dev.api.rendasua.com`) under the version.

### Frontend CI (`frontend-ci.yml`)

Runs on pull requests and pushes to `main` and `prod` that change the web frontend or its dependencies. Checks TypeScript errors in changed files (existing errors in untouched files are ignored), runs ESLint on changed frontend files, runs all frontend Jest tests, and builds the frontend for production.

## Required Secrets

The following secrets must be configured in your GitHub repository:

### AWS Credentials

- `AWS_ROLE_ARN`: ARN of the IAM role for GitHub Actions
- `AWS_ACCOUNT_ID`: AWS account ID for CDK deployment

### Backend Secrets

- `HASURA_GRAPHQL_ADMIN_SECRET`: Hasura admin secret
- `AWS_ACCESS_KEY_ID`: AWS access key for backend
- `AWS_SECRET_ACCESS_KEY`: AWS secret key for backend

### Mobile OTA

- `EXPO_TOKEN`: Expo access token used by `deploy-mobile-ota.yml` and `deploy-mobile-ota-dev.yml`

## Environment Variables

### CDK Deployment

- `AWS_REGION`: AWS region (default: `ca-central-1`)
- `CDK_ENVIRONMENT`: Target environment (default: `development`)

### Backend Deployment

- `LIGHTSAIL_CONTAINER_SERVICE`: Lightsail service name
- `ECR_REPOSITORY`: ECR repository name
- `ECR_REGISTRY`: ECR registry URL

## Manual Deployment

### CDK Infrastructure

```bash
# Deploy to development
yarn cdk:deploy:dev

# Deploy to staging
yarn cdk:deploy:staging

# Deploy to production
yarn cdk:deploy:prod

# Bootstrap CDK (first time only)
yarn cdk:bootstrap

# View differences
yarn cdk:diff

# Synthesize template
yarn cdk:synth
```

### Backend

```bash
# Build backend
yarn build:backend

# Deploy backend
# (Use GitHub Actions workflow)
```

## Monitoring

### CDK Deployment

- Check CloudFormation console for deployment status
- Monitor CloudWatch logs for Lambda functions
- Verify EventBridge rules are active

### Backend Deployment

- Check Lightsail console for container service status
- Monitor application logs in Lightsail
- Verify ECR repository for new images

## Troubleshooting

### CDK Issues

1. **Bootstrap Required**: Run `yarn cdk:bootstrap` first
2. **Permission Errors**: Verify IAM role has required permissions
3. **Environment Issues**: Check environment variables and secrets

### Backend Issues

1. **Build Failures**: Check Node.js version and dependencies
2. **Deployment Failures**: Verify Lightsail service configuration
3. **Environment Issues**: Check environment variables in deployment

## Security

- All workflows use OIDC for AWS authentication
- Production deployments require manual approval
- Secrets are encrypted and never logged
- Least privilege IAM roles are used
