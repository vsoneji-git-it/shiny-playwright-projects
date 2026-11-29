import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Kafka, logLevel } from "kafkajs";

type KafkaEvent = {
  correlationId: string;
  sentAt: string;
  payload: {
    source: string;
    testId: string;
  };
};

type ReceivedEvent = { event: unknown } | { error: Error };

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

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

    const brokers = requiredEnv("KAFKA_BROKERS")
      .split(",")
      .map((broker) => broker.trim())
      .filter(Boolean);
    if (brokers.length === 0) {
      throw new Error("KAFKA_BROKERS must contain at least one broker");
    }

    const topic = requiredEnv("KAFKA_TEST_TOPIC");
    const sslValue = process.env.KAFKA_SSL?.trim().toLowerCase();
    if (sslValue && sslValue !== "true" && sslValue !== "false") {
      throw new Error('KAFKA_SSL must be "true" or "false"');
    }
    const ssl = sslValue !== "false";

    const username = process.env.KAFKA_SASL_USERNAME?.trim();
    const password = process.env.KAFKA_SASL_PASSWORD;
    const mechanism = process.env.KAFKA_SASL_MECHANISM?.trim().toLowerCase();
    const hasSaslSetting = Boolean(username || password || mechanism);

    let sasl:
      | {
          mechanism: "plain" | "scram-sha-256" | "scram-sha-512";
          username: string;
          password: string;
        }
      | undefined;

    if (hasSaslSetting) {
      if (!username || !password || !mechanism) {
        throw new Error(
          "Set KAFKA_SASL_USERNAME, KAFKA_SASL_PASSWORD, and KAFKA_SASL_MECHANISM together",
        );
      }
      if (!ssl) {
        throw new Error("TLS must be enabled when Kafka SASL credentials are used");
      }
      if (
        mechanism !== "plain" &&
        mechanism !== "scram-sha-256" &&
        mechanism !== "scram-sha-512"
      ) {
        throw new Error(
          "KAFKA_SASL_MECHANISM must be plain, scram-sha-256, or scram-sha-512",
        );
      }
      sasl = { mechanism, username, password };
    }

    const runId = randomUUID();
    const kafka = new Kafka({
      clientId: `${process.env.KAFKA_CLIENT_ID?.trim() || "playwright-kafka-integration"}-${runId}`,
      brokers,
      ssl,
      sasl,
      logLevel: logLevel.ERROR,
      connectionTimeout: 10_000,
      requestTimeout: 15_000,
      retry: { retries: 1 },
    });
    const producer = kafka.producer();
    const consumer = kafka.consumer({
      groupId: `playwright-kafka-${runId}`,
    });
    let producerConnected = false;
    let consumerConnected = false;

    try {
      await consumer.connect();
      consumerConnected = true;
      await producer.connect();
      producerConnected = true;

      let markGroupJoined!: () => void;
      const groupJoined = new Promise<void>((resolve) => {
        markGroupJoined = resolve;
      });
      consumer.on(consumer.events.GROUP_JOIN, markGroupJoined);

      let receiveEvent!: (result: ReceivedEvent) => void;
      const receivedEvent = new Promise<ReceivedEvent>((resolve) => {
        receiveEvent = resolve;
      });

      await consumer.subscribe({ topic, fromBeginning: true });
      await consumer.run({
        eachMessage: async ({ message }) => {
          if (message.key?.toString("utf8") !== runId) return;

          try {
            if (!message.value) {
              throw new Error("Correlated Kafka message had no value");
            }
            receiveEvent({ event: JSON.parse(message.value.toString("utf8")) });
          } catch (error) {
            receiveEvent({
              error:
                error instanceof Error ? error : new Error(String(error)),
            });
          }
        },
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
      await producer.send({
        topic,
        messages: [{ key: runId, value: JSON.stringify(event) }],
      });

      const result = await waitFor(
        receivedEvent,
        30_000,
        `the correlated event on topic "${topic}"`,
      );
      if ("error" in result) throw result.error;
      expect(result.event).toEqual(event);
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
