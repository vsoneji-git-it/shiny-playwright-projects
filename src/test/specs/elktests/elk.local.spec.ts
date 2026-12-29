import { expect, test } from "@playwright/test";
import {
  createElasticsearchClient,
  ElasticsearchHttpError,
  type ElasticsearchHit,
} from "../../../main/services/elasticsearch/elasticsearchClient";
import { getElasticsearchConfig } from "../../config/ELKConfig";
import { seedLocalElk } from "../../support/seedLocalElk";
import { attachElasticsearchReport } from "../../support/testReporting";

const requiredFields = [
  "@timestamp",
  "event.action",
  "event.type",
  "service.name",
  "log.level",
  "labels.topic",
  "trace.id",
] as const;
const expectedTopics = [
  "trade",
  "cash",
  "ord",
  "adj",
  "error",
  "info",
  "polling",
];
const expectedEventTypes = ["1", "2", "3", "5", "31", "11", "99"];

test.describe("Standalone Elasticsearch log validation", () => {
  test.skip(
    process.env.ELK_INTEGRATION !== "1",
    "Set ELK_INTEGRATION=1 to run against the configured Elasticsearch instance",
  );
  test.describe.configure({ mode: "serial" });

  const config = getElasticsearchConfig();
  const client = createElasticsearchClient(config);

  test.beforeAll(async () => {
    if (process.env.ELK_INTEGRATION !== "1") return;
    if (process.env.ELK_SERVERLESS !== "1") {
      const health = await client.getClusterHealth();
      expect(["green", "yellow"]).toContain(health.status);
    }
    await seedLocalElk();
  });

  test("connects with configured TLS/auth and validates the node version", async ({
  }, testInfo) => {
    const response = await client.request<{ version?: { number?: string } }>(
      "GET",
      "/",
    );
    const version = response.data?.version?.number;
    expect(version).toBe(process.env.ELK_EXPECTED_VERSION?.trim() || "8.16.1");
    await testInfo.attach("Elasticsearch connection", {
      body: Buffer.from(
        JSON.stringify(
          {
            endpoint: config.url.origin,
            index: config.index,
            version,
            tlsVerification: config.url.protocol === "https:" && config.verifyTls,
            authenticated:
              config.password !== undefined || config.apiKey !== undefined,
          },
          null,
          2,
        ),
      ),
      contentType: "application/json",
    });
  });

  test("rejects invalid credentials", async () => {
    test.skip(
      config.password === undefined && config.apiKey === undefined,
      "Set ELK_PASSWORD or ELK_API_KEY to verify Elasticsearch authentication",
    );
    const invalidClient = createElasticsearchClient({
      ...config,
      password:
        config.apiKey === undefined ? "deliberately-invalid-password" : undefined,
      apiKey:
        config.apiKey === undefined
          ? undefined
          : "deliberately-invalid-api-key",
    });
    await expect(invalidClient.count(config.index)).rejects.toMatchObject({
      statusCode: 401,
    } satisfies Partial<ElasticsearchHttpError>);
  });

  test("validates required fields and expected event types on every fixture", async ({
  }, testInfo) => {
    const hits = await client.searchAll<Record<string, unknown>>(
      config.index,
      {
        match_all: {},
      },
      2,
    );
    expect(hits.length).toBeGreaterThanOrEqual(expectedEventTypes.length);

    for (const hit of hits) {
      for (const path of requiredFields) {
        const value = path
          .split(".")
          .reduce<unknown>(
            (current, key) =>
              current && typeof current === "object"
                ? (current as Record<string, unknown>)[key]
                : undefined,
            hit._source,
          );
        expect(value, `${hit._id} is missing ${path}`).toBeTruthy();
      }
    }

    const actualTypes = new Set(
      hits.map((hit) => {
        const event = hit._source.event as Record<string, unknown>;
        return String(event.type);
      }),
    );
    for (const eventType of expectedEventTypes) {
      expect(actualTypes).toContain(eventType);
    }
    await attachElasticsearchReport(
      testInfo,
      config,
      "match_all",
      hits as ElasticsearchHit[],
    );
  });

  test("covers every local topic and reports counts without duplicate trace IDs", async ({
  }, testInfo) => {
    const counts = await client.countByTopic(config.index);
    for (const topic of expectedTopics) {
      expect(
        counts[topic] || 0,
        `Topic "${topic}" has no documents`,
      ).toBeGreaterThan(0);
    }
    expect(counts).toEqual(
      Object.fromEntries(expectedTopics.map((topic) => [topic, 1])),
    );

    const hits =
      await client.searchAll<Record<string, unknown>>(config.index, {
        match_all: {},
      });
    const traceIds = hits.map(
      (hit) => (hit._source.trace as Record<string, unknown>).id,
    );
    expect(new Set(traceIds).size).toBe(traceIds.length);
    await attachElasticsearchReport(
      testInfo,
      config,
      "match_all",
      hits as ElasticsearchHit[],
    );
  });

  test("finds all seeded events in the requested time range", async ({}, testInfo) => {
    const queryText = "@timestamp:[now-15m TO now]";
    const hits = await client.searchAll(config.index, {
      range: {
        "@timestamp": { gte: "now-15m", lte: "now" },
      },
    });
    expect(hits.length).toBeGreaterThanOrEqual(expectedEventTypes.length);
    await attachElasticsearchReport(testInfo, config, queryText, hits);
  });

  test("finds seeded ERROR logs and none for a known healthy trace", async (
    {},
    testInfo,
  ) => {
    const errorHits = await client.searchAll(config.index, {
      term: { "log.level": "ERROR" },
    });
    expect(errorHits).toHaveLength(1);
    expect(errorHits[0]._source.trace).toEqual({ id: "local-trace-error-001" });
    await attachElasticsearchReport(
      testInfo,
      config,
      'log.level:"ERROR"',
      errorHits,
    );

    const queryText =
      'trace.id:"local-trace-trade-001" AND log.level:"ERROR"';
    const hits = await client.searchAll(config.index, {
      bool: {
        filter: [
          { term: { "trace.id": "local-trace-trade-001" } },
          { term: { "log.level": "ERROR" } },
        ],
      },
    });
    expect(hits).toHaveLength(0);
    await attachElasticsearchReport(testInfo, config, queryText, hits);
  });

  test("waits for delayed documents and times out with the observed count", async () => {
    const probeId = "local-polling-probe";
    const documentPath = `/${encodeURIComponent(config.index)}/_doc/${probeId}?refresh=wait_for`;
    await client.request(
      "DELETE",
      documentPath,
      undefined,
      "application/json",
      [200, 404],
    );

    const delayedIndexing = (async () => {
      await new Promise((resolve) => setTimeout(resolve, 150));
      await client.request(
        "PUT",
        documentPath,
        JSON.stringify({
          "@timestamp": new Date().toISOString(),
          event: { action: "polling.probe", type: "99" },
          service: { name: "log-advisor-trading" },
          log: { level: "INFO" },
          labels: { topic: "polling" },
          trace: { id: "local-trace-polling-probe" },
          message: "Temporary polling probe",
        }),
      );
    })();

    try {
      const actualCount = await client.waitForDocs(
        config.index,
        expectedTopics.length + 1,
      );
      await delayedIndexing;
      expect(actualCount).toBeGreaterThanOrEqual(expectedTopics.length + 1);
      await expect(
        client.waitForDocs(config.index, expectedTopics.length + 2, 100),
      ).rejects.toThrow(
        new RegExp(
          `Timed out waiting for ${expectedTopics.length + 2} documents.*found ${expectedTopics.length + 1}`,
        ),
      );
    } finally {
      await delayedIndexing;
      await client.request(
        "DELETE",
        documentPath,
        undefined,
        "application/json",
        [200, 404],
      );
    }
  });

  test("distinguishes a valid empty result from a missing-index failure", async ({
  }, testInfo) => {
    const emptyQuery = { term: { "trace.id": "no-such-local-trace" } };
    const hits = await client.searchAll(config.index, emptyQuery);
    expect(hits).toEqual([]);
    await attachElasticsearchReport(
      testInfo,
      config,
      'trace.id:"no-such-local-trace"',
      hits,
    );

    await expect(
      client.searchAll(config.index, { definitely_not_a_query: {} }),
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(
      client.count(`${config.index}-missing`),
    ).rejects.toBeInstanceOf(ElasticsearchHttpError);
  });
});
