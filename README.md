# Kafka QA Agent prototype

A beginner-friendly, read-only Kafka QA demo that combines a TypeScript
orchestrator with a small Python agent. It runs against local JSON fixtures, so
no Kafka broker, credentials, or database is needed.

## What it demonstrates

1. The TypeScript orchestrator loads a Kafka topic fixture and sends a JSON
   request to the Python agent over standard input.
2. The agent plans a supported QA task and selects its `inspect_kafka_topic`
   tool.
3. The tool checks required order fields and allowed statuses.
4. The agent returns a structured report with its plan, tool result, findings,
   and summary.

This first milestone uses transparent rules rather than an LLM. It demonstrates
the tool-using agent pattern without an API key; an LLM planner and live Kafka
adapter can be added as separate next steps.

## Requirements

- Node.js 22.6 or newer
- Python 3.10 or newer
- Existing npm dependencies (`npm install` if they have not been installed)

If `python` is not on `PATH`, set `KAFKA_AGENT_PYTHON` to the Python executable
path before running the commands.

## Run the demo

```powershell
npm run agent:demo
npm run agent:demo -- malformed
```

The healthy scenario returns `passed`. The malformed scenario reports a missing
`order_id` and an unexpected order status. Add `--fail-on-findings` to return a
non-zero exit code when the report contains findings:

```powershell
npm run agent:demo -- malformed --fail-on-findings
```

## Run focused tests

```powershell
npm run test:agent
```

## Run the local KafkaJS tests

Kafka tests live in `tests/KAFKAtests`. The producer test verifies a keyed JSON
publish, and the integration test verifies that a consumer with a unique group
ID receives the matching event. The consumer ignores older records and uses
the test topic's existing messages to establish its initial offset. The tests
are skipped unless `KAFKA_INTEGRATION=1` is set. The default local settings
assume a plaintext broker at `localhost:9092` and an existing
`playwright-integration` topic.

Run against the local Docker broker:

```powershell
$env:KAFKA_INTEGRATION = "1"
npm run test:kafka
npx playwright show-report
```

The list reporter prints each test and its steps in the terminal. The HTML
report includes JSON attachments for every test: fixture input/output for agent
tests, and broker/security settings, topic, published message, acknowledgement,
and consumed message details for broker tests. Credentials are never included.
Use `npm run test:kafka:integration` to run only the produce-consume test.

Override these optional settings when needed:

- `KAFKA_BROKERS` — comma-separated broker addresses; defaults to
  `localhost:9092`
- `KAFKA_TEST_TOPIC` — existing topic reserved for integration testing;
  defaults to `playwright-integration`
- `KAFKA_SSL` — defaults to `false`; set to `true` for TLS
- `KAFKA_CLIENT_ID` — base client ID; a unique run ID is appended
- `KAFKA_SASL_MECHANISM` — `plain`, `scram-sha-256`, or `scram-sha-512`
- `KAFKA_SASL_USERNAME` and `KAFKA_SASL_PASSWORD` — both required with SASL;
  SASL credentials require TLS

For an authenticated broker, set the SASL credentials and TLS explicitly:

```powershell
$env:KAFKA_INTEGRATION = "1"
$env:KAFKA_BROKERS = "broker.example:9092"
$env:KAFKA_TEST_TOPIC = "playwright-integration"
$env:KAFKA_SSL = "true"
$env:KAFKA_SASL_MECHANISM = "plain"
$env:KAFKA_SASL_USERNAME = "your-username"
$env:KAFKA_SASL_PASSWORD = "your-password"
npm run test:kafka
```

Provide credentials through your local secret store or CI secret variables;
never commit them or print them in test output. AWS Secrets Manager retrieval
is not part of this first integration milestone.

## SQL database QA agent

The TypeScript Playwright SQL Server helpers live in `tests/dbtests`. They use
Windows Integrated Security through `msnodesqlv8` and do not accept or store
SQL usernames or passwords. Install Microsoft ODBC Driver 18 or 17 for SQL
Server on every standalone Windows machine.

Check the installed SQL Server ODBC driver:

```powershell
npm run check:db:odbc
```

Set the server and database in the local environment, then run the checks:

```powershell
$env:SQL_SERVER = "localhost\SQLEXPRESS"
$env:SQL_DATABASE = "master"
$env:SQL_ENCRYPT = "false"
$env:SQL_TRUST_SERVER_CERTIFICATE = "no"
$env:SQL_ODBC_DRIVER = "ODBC Driver 18 for SQL Server"
npm run test:db
```

The tests use the current Windows identity; ensure that identity has access to
the database and `dbo.TestOrders`. They exercise the full connection/query/
result path for all-orders, unshipped-orders, and sales-by-category queries,
and fail if a query returns no rows. The live tests run only when `SQL_SERVER`
and `SQL_DATABASE` are set. The helper exposes `dbconnection`, `dbquery`,
`dbexecution`, and `getResults`. `dbexecution` always rolls back its
transaction.

The `SQL Database Tests` GitHub Actions workflow runs at 08:00 UTC Monday
through Friday. It requires a self-hosted Windows x64 runner on the SQL Express
machine, with ODBC Driver 18 installed and the runner's Windows identity
authorized to read `dbo.TestOrders`. It can also be started manually.

## Extending the prototype

- Add a real Kafka reader behind the inspection tool, keeping it read-only.
- Add Playwright, PostgreSQL, and SQL Server checks as separate tools that the
  orchestrator can run and report together.
- Add an LLM planner with explicit tool allowlisting and human approval for any
  action that changes data or infrastructure.
