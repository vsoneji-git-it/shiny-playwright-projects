import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElasticsearchClient } from "../../main/services/elasticsearch/elasticsearchClient.ts";
import { getElasticsearchConfig } from "../config/ELKConfig.ts";

const fixtureDirectory = fileURLToPath(
  new URL("../resources/testData/elk", import.meta.url),
);

const localIndexMapping = {
  mappings: {
    properties: {
      "@timestamp": { type: "date" },
      event: {
        properties: {
          action: { type: "keyword" },
          type: { type: "keyword" },
        },
      },
      service: { properties: { name: { type: "keyword" } } },
      log: { properties: { level: { type: "keyword" } } },
      labels: { properties: { topic: { type: "keyword" } } },
      trace: { properties: { id: { type: "keyword" } } },
      message: { type: "text" },
      transaction: { properties: { amount: { type: "double" } } },
      error: {
        properties: {
          type: { type: "keyword" },
          message: { type: "text" },
        },
      },
    },
  },
};

export async function seedLocalElk(): Promise<void> {
  const config = getElasticsearchConfig();
  const client = createElasticsearchClient(config);
  const exists = await client.request<never>(
    "HEAD",
    `/${encodeURIComponent(config.index)}`,
    undefined,
    "application/json",
    [200, 404],
  );
  if (exists.statusCode === 404) {
    await client.request(
      "PUT",
      `/${encodeURIComponent(config.index)}`,
      JSON.stringify(localIndexMapping),
    );
  }
  const timestamp = new Date().toISOString();
  const fixtureNames = readdirSync(fixtureDirectory)
    .filter((name) => name.endsWith(".ndjson"))
    .sort();
  if (fixtureNames.length === 0) {
    throw new Error(`No NDJSON fixtures found in ${fixtureDirectory}`);
  }
  const bulkBody = fixtureNames
    .map((name) =>
      readFileSync(join(fixtureDirectory, name), "utf8").replaceAll(
        "{{timestamp}}",
        timestamp,
      ),
    )
    .join("")
    .concat("\n");

  const bulkResponse = await client.request<{
    errors?: boolean;
    items?: Array<Record<string, { status?: number; error?: unknown }>>;
  }>(
    "POST",
    `/${encodeURIComponent(config.index)}/_bulk?refresh=wait_for`,
    bulkBody,
    "application/x-ndjson",
  );
  if (bulkResponse.data?.errors) {
    const failures = (bulkResponse.data.items || [])
      .flatMap((item) => Object.values(item))
      .filter((item) => item.error)
      .map((item) => ({ status: item.status, error: item.error }));
    throw new Error(
      `Elasticsearch rejected fixture documents: ${JSON.stringify(failures)}`,
    );
  }

  const count = await client.waitForDocs(config.index, fixtureNames.length);
  console.log(
    `Seeded ${fixtureNames.length} local fixtures into "${config.index}" (index now contains ${count} documents).`,
  );
}
