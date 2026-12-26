# Standalone Elasticsearch log validation

This Playwright suite targets an Elasticsearch 8.x node directly. It does not
depend on the trading application, VPN, or a remote LPL cluster. It creates or
updates only the dedicated `elk-local-advisor-trading` test index; it never
deletes documents or writes to `logs-advisor-trading`.

## Local setup

The local Elasticsearch Docker container must publish port `9200`. Start
Elasticsearch and Kibana if needed, then create the ignored local config file
from the safe example:

```powershell
if (-not (Test-Path .env.local)) { Copy-Item .env.example .env.local }
$env:ELK_INTEGRATION = "1"
npm run test:elk
```

`.env.local` is loaded by the shared ELK configuration used by both the tests
and the seed command. It is ignored by Git, and shell or CI environment values
take precedence over values in the file. The example targets an unsecured local
HTTP listener; leave `ELK_PASSWORD` unset for that setup because the client
rejects sending a password over HTTP.

For an authenticated cluster, edit only `.env.local` to use an HTTPS `ELK_URL`
and set `ELK_PASSWORD` there. Keep TLS verification enabled and optionally set
`ELK_CA_CERT_PATH` to the trusted CA PEM file. Setting
`ELK_TLS_REJECT_UNAUTHORIZED=false` is intended only for a local development
container with its generated self-signed certificate, and must not be combined
with `ELK_CA_CERT_PATH`. `ELK_PASSWORD` is never included in reports.

## Seed and run

The fixtures contain representative event types `1`, `2`, `3`, `5`, and `31`,
each with the required timestamp, event action, service, log level, topic, and
trace ID fields. Fixture timestamps are refreshed when seeded, making the
time-window test independent of when the container was created.

```powershell
npm run elk:seed
npm run test:elk
```

The test suite also seeds its fixtures before running, so `npm run test:elk`
alone is sufficient. Seeding uses deterministic document IDs and is safe to
repeat. It creates the index with explicit mappings when needed and uses the
Bulk API with `refresh=wait_for`. Tests check connectivity/authentication,
schema and event types, topic counts, duplicate trace IDs, time-window
filtering, positive and negative error-log queries, delayed-document polling,
malformed queries, and explicit missing-index failures.

The default test run skips live Elasticsearch checks unless
`ELK_INTEGRATION=1` is set. This prevents accidental network calls in ordinary
Playwright runs. Reports attach the matched hit JSON and a Kibana Discover URL
for each result.

## GitHub Actions

The `elk-tests.yml` workflow runs at 08:00 GMT Monday through Friday and can
also be started manually. It uses the same self-hosted Windows x64 runner as
the SQL DB tests, so that runner must have the unsecured local Elasticsearch
instance available at `http://localhost:9200`. The workflow writes only to the
dedicated `elk-local-advisor-trading` test index.

## Configuration

See [`.env.example`](../.env.example) for safe local defaults and optional
settings, and
[`elk.config.example.json`](../src/test/resources/config/elk.config.example.json)
for the supported environment-variable names. Without a local override, the
defaults are HTTPS on `localhost:9200`, username `elastic`, index
`elk-local-advisor-trading`, Kibana on `localhost:5601`, and strict TLS
certificate verification. Invalid configuration, HTTP errors, request
timeouts, malformed JSON, and failed fixture bulk items fail explicitly rather
than being returned as empty search results.

This workspace did not contain the prior Elasticsearch connector, topic
constants, or BAT suite JSON referenced in the supplied notes. The new
standalone Playwright suite therefore keeps its sample topics/types local and
does not modify unrelated application or BAT-suite configuration.

The local index uses an `elk-` prefix rather than `logs-`: Elasticsearch 8
ships a built-in `logs` data-stream template that rejects creating a regular
index named `logs-advisor-trading-local`. The custom prefix keeps fixture
upserts repeatable and isolated without changing cluster-wide templates.
