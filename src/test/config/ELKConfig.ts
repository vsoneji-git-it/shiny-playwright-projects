import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { config as loadEnv } from "dotenv";
import type { ElasticsearchConfig } from "../../main/services/elasticsearch/elasticsearchClient.ts";

const localEnvPath = resolve(process.cwd(), ".env.local");
if (existsSync(localEnvPath)) {
  const result = loadEnv({ path: localEnvPath });
  if (result.error) throw result.error;
}

function readBoolean(name: string, fallback: boolean): boolean {
  const value = process.env[name]?.trim().toLowerCase();
  if (value === undefined || value === "") return fallback;
  if (value === "true") return true;
  if (value === "false") return false;
  throw new Error(`${name} must be "true" or "false"`);
}

function readUrl(name: string, fallback: string): URL {
  const value = process.env[name]?.trim() || fallback;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} must be a valid absolute URL`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`${name} must use http or https`);
  }
  return url;
}

export function getElasticsearchConfig(): ElasticsearchConfig {
  const url = readUrl("ELK_URL", "https://localhost:9200");
  const username = process.env.ELK_USERNAME?.trim() || "elastic";
  const password = process.env.ELK_PASSWORD;
  if (password !== undefined && !password) {
    throw new Error("ELK_PASSWORD must not be empty when set");
  }
  const apiKey = process.env.ELK_API_KEY?.trim();
  if (process.env.ELK_API_KEY !== undefined && !apiKey) {
    throw new Error("ELK_API_KEY must not be empty when set");
  }
  if (password !== undefined && apiKey !== undefined) {
    throw new Error("Set either ELK_PASSWORD or ELK_API_KEY, not both");
  }
  if (
    (password !== undefined || apiKey !== undefined) &&
    url.protocol !== "https:"
  ) {
    throw new Error("ELK_PASSWORD and ELK_API_KEY require an HTTPS ELK_URL");
  }

  const caPath = process.env.ELK_CA_CERT_PATH?.trim();
  const verifyTls = readBoolean("ELK_TLS_REJECT_UNAUTHORIZED", true);
  if (caPath && !verifyTls) {
    throw new Error(
      "Use either ELK_CA_CERT_PATH or ELK_TLS_REJECT_UNAUTHORIZED=false, not both",
    );
  }

  const requestTimeoutMs = Number(
    process.env.ELK_REQUEST_TIMEOUT_MS?.trim() || "10000",
  );
  if (!Number.isInteger(requestTimeoutMs) || requestTimeoutMs <= 0) {
    throw new Error("ELK_REQUEST_TIMEOUT_MS must be a positive integer");
  }

  const index =
    process.env.ELK_TEST_INDEX?.trim() || "elk-local-advisor-trading";
  if (!/^[a-z0-9][a-z0-9._-]*$/.test(index)) {
    throw new Error(
      "ELK_TEST_INDEX must be a valid lowercase Elasticsearch index name",
    );
  }

  return {
    url,
    username,
    password,
    apiKey,
    verifyTls,
    caCertificate: caPath ? readFileSync(caPath) : undefined,
    index,
    kibanaUrl: readUrl("ELK_KIBANA_URL", "http://localhost:5601"),
    requestTimeoutMs,
  };
}
