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

## Run the KafkaJS integration test

The integration test publishes a uniquely keyed event and verifies that a
consumer with a unique group ID receives the matching event. The consumer reads
from the beginning of the topic so it cannot miss the new event while resolving
its initial offset; it ignores records whose key doesn't match this run. Use a
dedicated test topic, since older records on it will also be read. The test is
skipped unless `KAFKA_INTEGRATION=1` is set. The test topic must already exist,
and the Kafka principal needs permission to produce to it, consume from it, and
use a consumer group.

Required settings:

- `KAFKA_INTEGRATION=1`
- `KAFKA_BROKERS` — comma-separated broker addresses
- `KAFKA_TEST_TOPIC` — existing topic reserved for integration testing

Optional connection settings:

- `KAFKA_SSL` — defaults to `true`; set to `false` only for a trusted local
  plaintext broker
- `KAFKA_CLIENT_ID` — base client ID; a unique run ID is appended
- `KAFKA_SASL_MECHANISM` — `plain`, `scram-sha-256`, or `scram-sha-512`
- `KAFKA_SASL_USERNAME` and `KAFKA_SASL_PASSWORD` — both required with SASL;
  SASL credentials require TLS

For example, in PowerShell:

```powershell
$env:KAFKA_INTEGRATION = "1"
$env:KAFKA_BROKERS = "broker.example:9092"
$env:KAFKA_TEST_TOPIC = "playwright-integration"
$env:KAFKA_SASL_MECHANISM = "plain"
$env:KAFKA_SASL_USERNAME = "your-username"
$env:KAFKA_SASL_PASSWORD = "your-password"
npm run test:kafka:integration
```

Provide credentials through your local secret store or CI secret variables;
never commit them or print them in test output. AWS Secrets Manager retrieval
is not part of this first integration milestone.

## Extending the prototype

- Add a real Kafka reader behind the inspection tool, keeping it read-only.
- Add Playwright, PostgreSQL, and SQL Server checks as separate tools that the
  orchestrator can run and report together.
- Add an LLM planner with explicit tool allowlisting and human approval for any
  action that changes data or infrastructure.
