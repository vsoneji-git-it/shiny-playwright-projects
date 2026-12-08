import { Kafka, logLevel, type KafkaConfig } from "kafkajs";

function kafkaConnectionConfig(): KafkaConfig {
  const brokers = (process.env.KAFKA_BROKERS?.trim() || "localhost:9092")
    .split(",")
    .map((broker) => broker.trim())
    .filter(Boolean);
  if (brokers.length === 0) {
    throw new Error("KAFKA_BROKERS must contain at least one broker");
  }

  const sslValue = process.env.KAFKA_SSL?.trim().toLowerCase();
  if (sslValue && sslValue !== "true" && sslValue !== "false") {
    throw new Error('KAFKA_SSL must be "true" or "false"');
  }
  const ssl = sslValue === "true";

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

  return {
    brokers,
    ssl,
    sasl,
    logLevel: logLevel.ERROR,
    connectionTimeout: 10_000,
    requestTimeout: 15_000,
    retry: { retries: 1 },
  };
}

export type KafkaConnectionSummary = {
  brokers: string[];
  security: string;
};

export function getKafkaConnectionSummary(): KafkaConnectionSummary {
  const config = kafkaConnectionConfig();
  if (typeof config.brokers === "function") {
    throw new Error("Kafka broker discovery functions are not supported in tests");
  }

  return {
    brokers: [...config.brokers],
    security: config.sasl
      ? "TLS + SASL"
      : config.ssl
        ? "TLS"
        : "plaintext",
  };
}

export function createKafkaClient(clientId: string): Kafka {
  return new Kafka({ ...kafkaConnectionConfig(), clientId });
}
