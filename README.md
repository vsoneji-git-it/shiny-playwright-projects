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

## Extending the prototype

- Add a real Kafka reader behind the inspection tool, keeping it read-only.
- Add Playwright, PostgreSQL, and SQL Server checks as separate tools that the
  orchestrator can run and report together.
- Add an LLM planner with explicit tool allowlisting and human approval for any
  action that changes data or infrastructure.
