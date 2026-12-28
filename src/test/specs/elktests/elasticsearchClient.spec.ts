import { createServer } from "node:http";
import { expect, test } from "@playwright/test";
import { createElasticsearchClient } from "../../../main/services/elasticsearch/elasticsearchClient";

test("sends an encoded API key using Elasticsearch API-key authentication", async () => {
  let authorization: string | undefined;
  const server = createServer((request, response) => {
    authorization = request.headers.authorization;
    response.writeHead(200, { "content-type": "application/json" });
    response.end("{}");
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  try {
    const address = server.address();
    if (!address || typeof address === "string") {
      throw new Error("Could not determine the test server address");
    }

    const client = createElasticsearchClient({
      url: new URL(`http://127.0.0.1:${address.port}`),
      username: "elastic",
      apiKey: "encoded-test-api-key",
      verifyTls: true,
      index: "elk-test",
      kibanaUrl: new URL("http://127.0.0.1:5601"),
      requestTimeoutMs: 1_000,
    });

    await client.request("GET", "/");
    expect(authorization).toBe("ApiKey encoded-test-api-key");
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});
