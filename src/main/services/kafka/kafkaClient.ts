import { Kafka, type KafkaConfig } from "kafkajs";

export function createKafkaClient(
  clientId: string,
  config: KafkaConfig,
): Kafka {
  return new Kafka({ ...config, clientId });
}
