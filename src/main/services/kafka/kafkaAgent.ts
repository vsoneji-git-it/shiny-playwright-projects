import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));

export type KafkaMessage = {
  key: string;
  partition: number;
  offset: number;
  value: Record<string, unknown>;
};

export type AgentRequest = {
  goal: string;
  topic: string;
  messages: KafkaMessage[];
};

type AgentFinding = {
  code: string;
  severity: "error" | "warning";
  message: string;
  record_key: string;
  offset: number;
};

export type AgentReport = {
  status: "passed" | "issues_found";
  goal: string;
  topic: string;
  plan: string[];
  tool_results: {
    tool: string;
    records_inspected: number;
    partitions_seen: number[];
  }[];
  findings: AgentFinding[];
  summary: string;
};

function isFinding(value: unknown): value is AgentFinding {
  if (typeof value !== "object" || value === null) return false;
  const finding = value as Record<string, unknown>;
  return (
    typeof finding.code === "string" &&
    (finding.severity === "error" || finding.severity === "warning") &&
    typeof finding.message === "string" &&
    typeof finding.record_key === "string" &&
    typeof finding.offset === "number"
  );
}

function isToolResult(
  value: unknown,
): value is AgentReport["tool_results"][number] {
  if (typeof value !== "object" || value === null) return false;
  const result = value as Record<string, unknown>;
  return (
    typeof result.tool === "string" &&
    typeof result.records_inspected === "number" &&
    Array.isArray(result.partitions_seen) &&
    result.partitions_seen.every((partition) => typeof partition === "number")
  );
}

function isAgentReport(value: unknown): value is AgentReport {
  if (typeof value !== "object" || value === null) return false;
  const report = value as Record<string, unknown>;
  return (
    (report.status === "passed" || report.status === "issues_found") &&
    typeof report.goal === "string" &&
    typeof report.topic === "string" &&
    Array.isArray(report.plan) &&
    report.plan.every((step) => typeof step === "string") &&
    Array.isArray(report.tool_results) &&
    report.tool_results.every(isToolResult) &&
    Array.isArray(report.findings) &&
    report.findings.every(isFinding) &&
    typeof report.summary === "string"
  );
}

export function runKafkaAgent(request: AgentRequest): Promise<AgentReport> {
  const agentPath = resolve(__dirname, "kafka_agent.py");
  const python = process.env.KAFKA_AGENT_PYTHON || "python";

  return new Promise((resolveReport, reject) => {
    const child = spawn(python, [agentPath], { stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    let settled = false;

    const timeout = setTimeout(() => {
      child.kill();
      finish(new Error("Kafka agent timed out after 10 seconds"));
    }, 10_000);

    function finish(error?: Error, report?: AgentReport) {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      if (error) reject(error);
      else if (report) resolveReport(report);
    }

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.on("error", (error: Error) => {
      finish(new Error(`Unable to start the Python Kafka agent: ${error.message}`));
    });
    child.on("close", (code: number | null) => {
      if (code !== 0) {
        finish(new Error(`Python Kafka agent exited with code ${code}: ${stderr.trim()}`));
        return;
      }

      try {
        const parsed: unknown = JSON.parse(stdout);
        if (!isAgentReport(parsed)) {
          throw new Error("Python Kafka agent returned an invalid report shape");
        }
        finish(undefined, parsed);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        finish(new Error(`Unable to read the Python Kafka agent report: ${message}`));
      }
    });
    child.stdin.on("error", (error: Error) => {
      finish(new Error(`Unable to send input to the Python Kafka agent: ${error.message}`));
    });
    child.stdin.end(JSON.stringify(request));
  });
}

async function loadScenario(scenario: string): Promise<AgentRequest> {
  if (scenario !== "healthy" && scenario !== "malformed") {
    throw new Error(`Unknown scenario "${scenario}". Use "healthy" or "malformed".`);
  }
  const fixturePath = resolve(
    __dirname,
    "../../../test/resources/testData/kafka",
    `orders-${scenario}.json`,
  );
  const contents = await readFile(fixturePath, "utf8");
  const fixture: unknown = JSON.parse(contents);
  if (
    typeof fixture !== "object" ||
    fixture === null ||
    !("topic" in fixture) ||
    !("messages" in fixture) ||
    typeof fixture.topic !== "string" ||
    !Array.isArray(fixture.messages)
  ) {
    throw new Error(`Invalid Kafka fixture: ${fixturePath}`);
  }

  return {
    goal: `Inspect topic ${fixture.topic} for order-event quality issues`,
    topic: fixture.topic,
    messages: fixture.messages as KafkaMessage[],
  };
}

async function main() {
  const scenario = process.argv[2] || "healthy";
  const failOnFindings = process.argv.includes("--fail-on-findings");
  const request = await loadScenario(scenario);
  const report = await runKafkaAgent(request);
  console.log(JSON.stringify(report, null, 2));
  if (failOnFindings && report.findings.length > 0) {
    process.exitCode = 1;
  }
}

if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
