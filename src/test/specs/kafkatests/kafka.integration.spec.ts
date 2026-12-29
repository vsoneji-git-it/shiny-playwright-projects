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

type KafkaEvent = {
  correlationId: string;
  sentAt: string;
  payload: {
    source: string;
    testId: string;
  };
};

type ReceivedEvent =
  | { event: unknown; partition: number; offset: string }
  | { error: Error };

function waitFor<T>(
  promise: Promise<T>,
  timeoutMs: number,
  description: string,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`Timed out waiting for ${description}`)),
      timeoutMs,
    );
  });

  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

test.describe("KafkaJS integration", () => {
  test.skip(
    process.env.KAFKA_INTEGRATION !== "1",
    "Set KAFKA_INTEGRATION=1 to run against a Kafka cluster",
  );

  test("publishes and consumes a correlated event", async ({}, testInfo) => {
    test.setTimeout(60_000);

    const topic =
      process.env.KAFKA_TEST_TOPIC?.trim() || "playwright-integration";

    const runId = randomUUID();
    const kafkaConfig = getKafkaConfig();
    const connection = getKafkaConnectionSummary(kafkaConfig);
    const kafka = createKafkaClient(
      `${process.env.KAFKA_CLIENT_ID?.trim() || "playwright-kafka-integration"}-${runId}`,
      kafkaConfig,
    );
    const producer = kafka.producer();
    const consumer = kafka.consumer({
      groupId: `playwright-kafka-${runId}`,
    });
    let producerConnected = false;
    let consumerConnected = false;

    try {
      await test.step(
        `Connect to ${connection.brokers.join(", ")} (${connection.security}) and subscribe to ${topic}`,
        async () => {
          await consumer.connect();
          consumerConnected = true;
          await producer.connect();
          producerConnected = true;
        },
      );

      let markGroupJoined!: () => void;
      const groupJoined = new Promise<void>((resolve) => {
        markGroupJoined = resolve;
      });
      consumer.on(consumer.events.GROUP_JOIN, markGroupJoined);

      let receiveEvent!: (result: ReceivedEvent) => void;
      const receivedEvent = new Promise<ReceivedEvent>((resolve) => {
        receiveEvent = resolve;
      });

      await test.step(`Start consumer group playwright-kafka-${runId}`, async () => {
        await consumer.subscribe({ topic, fromBeginning: false });
        await consumer.run({
          eachMessage: async ({ partition, message }) => {
            if (message.key?.toString("utf8") !== runId) return;

            try {
              if (!message.value) {
                throw new Error("Correlated Kafka message had no value");
              }
              receiveEvent({
                event: JSON.parse(message.value.toString("utf8")),
                partition,
                offset: message.offset,
              });
            } catch (error) {
              receiveEvent({
                error:
                  error instanceof Error ? error : new Error(String(error)),
              });
            }
          },
        });
      });
      await waitFor(groupJoined, 20_000, "the Kafka consumer group to join");

      const event: KafkaEvent = {
        correlationId: runId,
        sentAt: new Date().toISOString(),
        payload: {
          source: "playwright-kafkajs-integration",
          testId: testInfo.testId,
        },
      };
      const producerAcknowledgement = await test.step(
        `Publish to ${topic} | message: ${JSON.stringify(event)}`,
        () =>
          producer.send({
            topic,
            messages: [{ key: runId, value: JSON.stringify(event) }],
          }),
      );

      const result = await waitFor(
        receivedEvent,
        30_000,
        `the correlated event on topic "${topic}"`,
      );
      if ("error" in result) throw result.error;
      await test.step(
        `Consume from ${topic} | partition: ${result.partition} | offset: ${result.offset} | message: ${JSON.stringify(result.event)}`,
        async () => {
          await attachJsonReport(testInfo, "Kafka exchange report", {
            connection,
            topic,
            consumerGroup: `playwright-kafka-${runId}`,
            messagePassed: event,
            producerAcknowledgement,
            messageConsumed: {
              payload: result.event,
              partition: result.partition,
              offset: result.offset,
            },
          });
          expect(result.event).toEqual(event);
        },
      );
    } finally {
      const disconnectResults = await Promise.allSettled([
        ...(consumerConnected ? [consumer.disconnect()] : []),
        ...(producerConnected ? [producer.disconnect()] : []),
      ]);
      const disconnectErrors = disconnectResults
        .filter((result) => result.status === "rejected")
        .map((result) => result.reason);
      if (disconnectErrors.length > 0) {
        throw new AggregateError(
          disconnectErrors,
          "Failed to disconnect from Kafka cleanly",
        );
      }
    }
  });
});
