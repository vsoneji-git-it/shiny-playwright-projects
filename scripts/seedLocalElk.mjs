import { seedLocalElk } from "../src/test/support/seedLocalElk.ts";

seedLocalElk().catch((error) => {
  console.error("Failed to seed local Elasticsearch fixtures:", error);
  process.exitCode = 1;
});
