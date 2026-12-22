import type { TestInfo } from "@playwright/test";
import type {
  ElasticsearchConfig,
  ElasticsearchHit,
} from "../../main/services/elasticsearch/elasticsearchClient";

export async function attachJsonReport(
  testInfo: TestInfo,
  name: string,
  details: unknown,
): Promise<void> {
  await testInfo.attach(name, {
    body: Buffer.from(JSON.stringify(details, null, 2)),
    contentType: "application/json",
  });
}

function discoverUrl(config: ElasticsearchConfig, query: string): string {
  const url = new URL("/app/discover", config.kibanaUrl);
  url.hash = `/?_a=(query:(language:kuery,query:'${encodeURIComponent(query)}'))`;
  return url.toString();
}

function escapeKqlValue(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

export async function attachElasticsearchReport(
  testInfo: TestInfo,
  config: ElasticsearchConfig,
  query: string,
  hits: ElasticsearchHit[],
): Promise<void> {
  const results = hits.map((hit) => {
    const source = hit._source as Record<string, unknown>;
    const trace = source.trace;
    const traceId =
      trace && typeof trace === "object"
        ? (trace as Record<string, unknown>).id
        : undefined;
    const filter =
      traceId === undefined
        ? `_id:"${escapeKqlValue(hit._id)}"`
        : `trace.id:"${escapeKqlValue(String(traceId))}"`;
    return {
      id: hit._id,
      source: hit._source,
      kibanaDiscoverUrl: discoverUrl(config, filter),
    };
  });
  await testInfo.attach("Elasticsearch matched hits", {
    body: Buffer.from(
      JSON.stringify(
        {
          index: config.index,
          query,
          matchedCount: hits.length,
          results,
        },
        null,
        2,
      ),
    ),
    contentType: "application/json",
  });
}
