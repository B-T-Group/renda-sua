# Hasura CORS on existing EC2 instances

The default browser origins are defined in `apps/cdk/src/main.ts`:

| Environment | Default origins |
|---|---|
| DEV | `https://dev.rendasua.com`, `https://dev-app.rendasua.com`, `http://localhost:4200`, `http://127.0.0.1:4200`, `https://hasura-dev.rendasua.com` |
| Production | `https://rendasua.com`, `https://www.rendasua.com`, `https://app.rendasua.com`, `https://hasura.rendasua.com` |

CDK context `hasuraDevGraphqlCorsDomain` or `hasuraProdGraphqlCorsDomain` overrides the corresponding default.

CDK writes `HASURA_GRAPHQL_CORS_DOMAIN` into `/opt/hasura/.env` through EC2 user data. User data runs only on first boot, so deploying CDK does not change the running container on an existing instance. `docker restart hasura` also keeps the environment captured when the container was created.

## Apply to an existing instance

Run from the repository root with AWS credentials for account `235680477887` in the standard AWS environment variables. The script uses `ca-central-1` and finds the instance through the matching CloudFormation stack.

DEV:

```bash
python3 scripts/apply-hasura-cors.py dev --dry-run
python3 scripts/apply-hasura-cors.py dev
```

Production, only at promotion and after approval:

```bash
python3 scripts/apply-hasura-cors.py prod --dry-run
python3 scripts/apply-hasura-cors.py prod --confirm-prod
```

The script adds the app origin through SSM Run Command and keeps every existing origin. It saves a root-only backup as `/opt/hasura/.env.backup-cors-*`, then recreates the container using the same image. Expect a brief interruption. If the new container fails its health or CORS checks, the script restores the previous env file and container. Rerunning it when all origins are active does not restart Hasura.

If the defaults in `apps/cdk/src/main.ts` gain another origin, add that origin to the remote `TARGETS` in `scripts/apply-hasura-cors.py` as well.

## Verify

```bash
curl -sS -o /dev/null -D - -X OPTIONS https://hasura.rendasua.com/v1/graphql \
  -H 'Origin: https://app.rendasua.com' \
  -H 'Access-Control-Request-Method: POST' \
  -H 'Access-Control-Request-Headers: content-type,authorization'
```

The response should include `access-control-allow-origin: https://app.rendasua.com`. Repeat with each existing origin.
