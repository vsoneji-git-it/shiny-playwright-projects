# QA Test Workspace for KAFKA, ELK and DB

This repository contains independent Playwright checks for Kafka, Elasticsearch, and SQL Server, plus a fixture-based Kafka QA agent demo.

## Project layout

- `src/main/services` — reusable database, Elasticsearch, and Kafka adapters.
- `src/test/specs` — Playwright suites, grouped as `dbtests`, `elktests`, and
  `kafkatests`.
- `src/test/config` — typed configuration loaded from local environment
  variables.
- `src/test/resources` — safe config examples, suite mappings, and test data.
- `src/test/examples` — exploratory examples, excluded from the normal suite.
- `scripts` — local validation/seeding commands.
- `docs` — suite-specific setup and layout notes.
- `logs` — generated Playwright results and HTML reports.

See [the layout guide](docs/test-layout.md) and
[`suite-mapping.json`](src/test/resources/suite-mapping.json).
For reporting vulnerabilities, see the [security policy](SECURITY.md).

## Requirements

- Node.js 22.6 or newer
- Python 3.10 or newer for the Kafka fixture-agent tests
- Existing npm dependencies (`npm install` if needed)

Set `KAFKA_AGENT_PYTHON` if `python` is not on `PATH`.

## Run tests

```powershell
npm run test:db
npm run test:elk
npm run test:kafka
npm run test:all
```

`test:all` runs the configured Playwright specs in Chromium. External-service
checks remain opt-in: SQL live queries require `SQL_SERVER` and `SQL_DATABASE`;
Elasticsearch requires `ELK_INTEGRATION=1`; Kafka broker tests require
`KAFKA_INTEGRATION=1`. Fixture-based tests run without those services.

## SQL Server

The primary DB suite uses Windows Integrated Security through Microsoft ODBC
Driver 18 or 17 and never accepts SQL usernames or passwords. Check the
installed driver:

```powershell
npm run check:db:odbc
```

Configure the local environment and run against a SQL Server containing
`dbo.TestOrders`:

```powershell
$env:SQL_SERVER = "localhost\SQLEXPRESS"
$env:SQL_DATABASE = "master"
$env:SQL_ENCRYPT = "false"
$env:SQL_TRUST_SERVER_CERTIFICATE = "no"
$env:SQL_ODBC_DRIVER = "ODBC Driver 18 for SQL Server"
npm run test:db
```

See [`database.config.example.json`](src/test/resources/config/database.config.example.json)
for the non-secret settings. The live checks issue read-only queries; the
`dbexecution` helper rolls its transaction back.

An additional SQL-login connectivity check is opt-in and reads its credentials
only from the environment:

```powershell
$env:SQL_INTEGRATION = "1"
$env:SQL_HOST = "localhost"
$env:SQL_USERNAME = "<your-test-user>"
$env:SQL_PASSWORD = "<your-test-password>"
$env:SQL_DATABASE = "master"
npm run test:sql:integration
```

Never commit or print the SQL password. The PostgreSQL pool helper is available
at `src/main/services/database/postgresClient.ts`; its environment settings are
listed in [`postgres.config.example.json`](src/test/resources/config/postgres.config.example.json).

## Elasticsearch

See [the standalone ELK guide](docs/elktests.md). Seed the dedicated local
index and run validations with:

```powershell
$env:ELK_URL = "http://localhost:9200"
$env:ELK_INTEGRATION = "1"
npm run elk:seed
npm run test:elk
```

For secured Elasticsearch, use HTTPS and set `ELK_PASSWORD` only in the local
environment. The client rejects credentials over HTTP. Fixtures go to the
isolated `elk-local-advisor-trading` index; they do not write to the
production-looking `logs-advisor-trading` index.

## Kafka

`test:kafka` runs the local Kafka agent tests and broker checks. The producer
and produce/consume integration tests are skipped unless
`KAFKA_INTEGRATION=1` is set. Defaults use `localhost:9092` and the existing
`playwright-integration` topic.

```powershell
$env:KAFKA_INTEGRATION = "1"
npm run test:kafka
```

For SASL, set `KAFKA_SSL=true`, `KAFKA_SASL_MECHANISM`,
`KAFKA_SASL_USERNAME`, and `KAFKA_SASL_PASSWORD` in the environment. Credentials
require TLS and are not included in reports. See
[`kafka.config.example.json`](src/test/resources/config/kafka.config.example.json).

The fixture-driven Python agent can also be run directly:

```powershell
npm run agent:demo
npm run agent:demo -- malformed
npm run agent:demo -- malformed --fail-on-findings
```

Playwright writes test results to `logs/test-results` and the HTML report to
`playwright-report`.
