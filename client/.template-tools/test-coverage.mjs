import { spawnSync } from "node:child_process";
import { access, rm } from "node:fs/promises";

const files = ["coverage/lcov.info", "coverage/cobertura-coverage.xml"];
await Promise.all(files.map((file) => rm(file, { force: true })));
const result = spawnSync("pnpm", ["exec", "ng", "test", "--watch=false", "--coverage"], {
  stdio: "inherit",
});
const status = result.status ?? 1;
try {
  await Promise.all(files.map((file) => access(file)));
  await import("./normalize-coverage.mjs");
} catch {
  // Preserve failures, and require the configured coverage reports after a passing run.
  if (status === 0) {
    console.error("Angular coverage reports are missing or could not be normalized.");
    process.exitCode = 1;
  }
}
process.exitCode ||= status;
