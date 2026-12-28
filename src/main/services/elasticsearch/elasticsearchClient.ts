import http from "node:http";
import https from "node:https";
import type { IncomingMessage, RequestOptions } from "node:http";

export type ElasticsearchConfig = {
  url: URL;
  username: string;
  password?: string;
  apiKey?: string;
  verifyTls: boolean;
  caCertificate?: Buffer;
  index: string;
  kibanaUrl: URL;
  requestTimeoutMs: number;
};

export type ElasticsearchHit<T = Record<string, unknown>> = {
  _id: string;
  _source: T;
  sort?: unknown[];
};

export class ElasticsearchHttpError extends Error {
  readonly statusCode: number;

  constructor(
    statusCode: number,
    method: string,
    path: string,
    responseBody: string,
  ) {
    super(
      `${method} ${path} failed with HTTP ${statusCode}${responseBody ? `: ${responseBody}` : ""}`,
    );
    this.name = "ElasticsearchHttpError";
    this.statusCode = statusCode;
  }
}

type ElasticsearchResponse<T> = {
  statusCode: number;
  data?: T;
  body: string;
};

export class ElasticsearchClient {
  readonly config: ElasticsearchConfig;

  constructor(config: ElasticsearchConfig) {
    this.config = config;
  }

  async request<T>(
    method: "GET" | "PUT" | "POST" | "HEAD" | "DELETE",
    path: string,
    body?: string,
    contentType = "application/json",
    acceptedStatusCodes: number[] = [200, 201],
  ): Promise<ElasticsearchResponse<T>> {
    const url = new URL(path, this.config.url);
    const headers: Record<string, string> = {
      accept: "application/json",
    };
    if (this.config.apiKey !== undefined) {
      headers.authorization = `ApiKey ${this.config.apiKey}`;
    } else if (this.config.password !== undefined) {
      headers.authorization = `Basic ${Buffer.from(
        `${this.config.username}:${this.config.password}`,
      ).toString("base64")}`;
    }
    if (body !== undefined) {
      headers["content-type"] = contentType;
      headers["content-length"] = Buffer.byteLength(body).toString();
    }

    const requestOptions: RequestOptions = {
      method,
      headers,
      timeout: this.config.requestTimeoutMs,
    };
    const response = await new Promise<{
      statusCode: number;
      body: string;
    }>((resolve, reject) => {
      const handleResponse = (incoming: IncomingMessage) => {
        const chunks: Buffer[] = [];
        incoming.on("data", (chunk: Buffer | string) => {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        });
        incoming.on("error", reject);
        incoming.on("end", () => {
          resolve({
            statusCode: incoming.statusCode || 0,
            body: Buffer.concat(chunks).toString("utf8"),
          });
        });
      };

      const request =
        url.protocol === "https:"
          ? https.request(url, {
              ...requestOptions,
              agent: new https.Agent({
                rejectUnauthorized: this.config.verifyTls,
                ca: this.config.caCertificate,
              }),
            }, handleResponse)
          : http.request(url, requestOptions, handleResponse);

      request.on("error", reject);
      request.on("timeout", () => {
        request.destroy(
          new Error(
            `Request timed out after ${this.config.requestTimeoutMs}ms: ${method} ${path}`,
          ),
        );
      });
      if (body !== undefined) request.write(body);
      request.end();
    });

    if (!acceptedStatusCodes.includes(response.statusCode)) {
      throw new ElasticsearchHttpError(
        response.statusCode,
        method,
        path,
        response.body,
      );
    }

    if (method === "HEAD" || !response.body) {
      return { statusCode: response.statusCode, body: response.body };
    }

    try {
      return {
        statusCode: response.statusCode,
        body: response.body,
        data: JSON.parse(response.body) as T,
      };
    } catch (error) {
      throw new Error(
        `Elasticsearch returned invalid JSON for ${method} ${path}`,
        { cause: error },
      );
    }
  }

  async getClusterHealth(): Promise<Record<string, unknown>> {
    const response = await this.request<Record<string, unknown>>(
      "GET",
      "/_cluster/health",
    );
    if (!response.data) {
      throw new Error("Elasticsearch returned no cluster health response");
    }
    return response.data;
  }

  async count(
    index: string,
    query: Record<string, unknown> = { match_all: {} },
  ): Promise<number> {
    const response = await this.request<{ count: number }>(
      "POST",
      `/${encodeURIComponent(index)}/_count`,
      JSON.stringify({ query }),
    );
    if (response.data?.count === undefined) {
      throw new Error(`Elasticsearch returned no count for index "${index}"`);
    }
    return response.data.count;
  }

  async searchAll<T = Record<string, unknown>>(
    index: string,
    query: Record<string, unknown>,
    pageSize = 250,
  ): Promise<ElasticsearchHit<T>[]> {
    if (!Number.isInteger(pageSize) || pageSize <= 0) {
      throw new Error("Elasticsearch search page size must be a positive integer");
    }

    const pitResponse = await this.request<{ id?: string }>(
      "POST",
      `/${encodeURIComponent(index)}/_pit?keep_alive=1m`,
    );
    let pitId = pitResponse.data?.id;
    if (!pitId) {
      throw new Error(`Elasticsearch returned no point-in-time ID for "${index}"`);
    }

    const allHits: ElasticsearchHit<T>[] = [];
    let searchAfter: unknown[] | undefined;
    let searchFailed = false;
    let searchError: unknown;
    try {
      while (true) {
        const requestBody: Record<string, unknown> = {
          size: pageSize,
          query,
          pit: { id: pitId, keep_alive: "1m" },
          sort: [{ _shard_doc: "asc" }],
          track_total_hits: true,
        };
        if (searchAfter) requestBody.search_after = searchAfter;

        const response = await this.request<{
          pit_id?: string;
          hits?: { hits?: ElasticsearchHit<T>[] };
        }>("POST", "/_search", JSON.stringify(requestBody));
        if (response.data?.pit_id) pitId = response.data.pit_id;
        const hits = response.data?.hits?.hits;
        if (!hits) {
          throw new Error(`Elasticsearch returned no hits response for "${index}"`);
        }

        allHits.push(...hits);
        if (hits.length < pageSize) return allHits;

        const lastSort = hits[hits.length - 1].sort;
        if (!lastSort) {
          throw new Error(
            "Elasticsearch search hit is missing its pagination sort value",
          );
        }
        searchAfter = lastSort;
      }
    } catch (error) {
      searchFailed = true;
      searchError = error;
      throw error;
    } finally {
      try {
        await this.request("DELETE", "/_pit", JSON.stringify({ id: pitId }));
      } catch (closeError) {
        if (searchFailed) {
          throw new AggregateError(
            [searchError, closeError],
            `Elasticsearch search failed and point-in-time cleanup also failed for "${index}"`,
          );
        }
        throw closeError;
      }
    }
  }

  async countByTopic(
    index: string,
  ): Promise<Record<string, number>> {
    const response = await this.request<{
      aggregations?: {
        by_topic?: { buckets?: Array<{ key: string; doc_count: number }> };
      };
    }>(
      "POST",
      `/${encodeURIComponent(index)}/_search`,
      JSON.stringify({
        size: 0,
        aggs: {
          by_topic: {
            terms: { field: "labels.topic", size: 100 },
          },
        },
      }),
    );
    const buckets = response.data?.aggregations?.by_topic?.buckets;
    if (!buckets) {
      throw new Error(`Elasticsearch returned no topic aggregation for "${index}"`);
    }
    return Object.fromEntries(
      buckets.map(({ key, doc_count }) => [key, doc_count]),
    );
  }

  async waitForDocs(
    index: string,
    expectedCount: number,
    timeoutMs = 15_000,
  ): Promise<number> {
    const deadline = Date.now() + timeoutMs;
    let actualCount = await this.count(index);
    while (actualCount < expectedCount && Date.now() < deadline) {
      const delayMs = Math.min(500, Math.max(0, deadline - Date.now()));
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      actualCount = await this.count(index);
    }
    if (actualCount < expectedCount) {
      throw new Error(
        `Timed out waiting for ${expectedCount} documents in "${index}"; found ${actualCount}`,
      );
    }
    return actualCount;
  }
}

export function createElasticsearchClient(
  config: ElasticsearchConfig,
): ElasticsearchClient {
  return new ElasticsearchClient(config);
}
