import type { TestInfo } from "@playwright/test";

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
