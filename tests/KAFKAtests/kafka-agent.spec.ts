import { expect, test } from "@playwright/test";
// @ts-ignore TS2306: orchestrator currently has no module declaration.
import { runKafkaAgent } from "../../src/orchestrator";
import { attachJsonReport } from "./testReporting";

test("agent reports a clean Kafka fixture as passed", async ({}, testInfo) => {
  const request = {
    goal: "Inspect topic orders for quality issues",
    topic: "orders",
    messages: [
      {
        key: "order-1",
        partition: 0,
        offset: 0,
        value: { order_id: "1", status: "paid" },
      },
    ],
  };

  await test.step(
    `Process fixture | connection: none | topic: ${request.topic} | message: ${JSON.stringify(request.messages[0])}`,
    async () => {
      const report = await runKafkaAgent(request);
      await attachJsonReport(testInfo, "Kafka fixture report", {
        connection: "Not used; fixture-based agent test",
        topic: request.topic,
        messagePassed: request.messages,
        messageConsumed: "Not applicable; no Kafka consumer is used",
        agentReport: report,
      });

      await test.step(
        `Agent result | status: ${report.status} | findings: ${report.findings.length}`,
        async () => {
          expect(report.status).toBe("passed");
          expect(report.tool_results[0].tool).toBe("inspect_kafka_topic");
          expect(report.findings).toEqual([]);
        },
      );
    },
  );
});

test("agent identifies missing fields and unexpected statuses", async ({}, testInfo) => {
  const request = {
    goal: "Inspect topic orders for quality issues",
    topic: "orders",
    messages: [
      {
        key: "order-2",
        partition: 1,
        offset: 4,
        value: { status: "mystery" },
      },
    ],
  };

  await test.step(
    `Process fixture | connection: none | topic: ${request.topic} | message: ${JSON.stringify(request.messages[0])}`,
    async () => {
      const report = await runKafkaAgent(request);
      await attachJsonReport(testInfo, "Kafka fixture report", {
        connection: "Not used; fixture-based agent test",
        topic: request.topic,
        messagePassed: request.messages,
        messageConsumed: "Not applicable; no Kafka consumer is used",
        agentReport: report,
      });

      await test.step(
        `Agent result | status: ${report.status} | findings: ${report.findings.length}`,
        async () => {
          expect(report.status).toBe("issues_found");
          expect(report.findings.map((finding) => finding.code)).toEqual([
            "MISSING_REQUIRED_FIELD",
            "UNKNOWN_STATUS",
          ]);
        },
      );
    },
  );
});
