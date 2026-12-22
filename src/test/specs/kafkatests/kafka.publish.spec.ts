import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import {
  createKafkaClient,
} from "../../../main/services/kafka/kafkaClient";
import {
  getKafkaConfig,
  getKafkaConnectionSummary,
} from "../../config/KafkaConfig";
import { attachJsonReport } from "../../support/testReporting";

test.describe("KafkaJS publishing", () => {
  test.skip(
    process.env.KAFKA_INTEGRATION !== "1",
    "Set KAFKA_INTEGRATION=1 to run against a Kafka broker",
  );

  test("publishes a keyed JSON event", async ({}, testInfo) => {
    const runId = randomUUID();
    const topic =
      process.env.KAFKA_TEST_TOPIC?.trim() || "playwright-integration";
    const kafkaConfig = getKafkaConfig();
    const connection = getKafkaConnectionSummary(kafkaConfig);
    const kafka = createKafkaClient(
      `playwright-kafka-publisher-${runId}`,
      kafkaConfig,
    );
    const producer = kafka.producer();
    let connected = false;

    try {
      const event = {
        id: runId,
        text: "Hello from the Kafka publishing test",
        createdAt: new Date().toISOString(),
      };

      await test.step(
        `Publish to ${topic} via ${connection.brokers.join(", ")} (${connection.security}) | message: ${JSON.stringify(event)}`,
        async () => {
          await producer.connect();
          connected = true;

          const result = await producer.send({
            topic,
            messages: [{ key: event.id, value: JSON.stringify(event) }],
          });
          await test.step(
            `Broker acknowledged publish to ${topic}; consume: not applicable`,
            async () => {
              await attachJsonReport(testInfo, "Kafka publish report", {
                connection,
                topic,
                messagePassed: event,
                messageConsumed:
                  "Not applicable; this test verifies publishing only",
                producerAcknowledgement: result,
              });

              expect(result).toHaveLength(1);
              expect(result[0].topicName).toBe(topic);
            },
          );
        },
      );
    } finally {
      if (connected) await producer.disconnect();
    }
  });
});
