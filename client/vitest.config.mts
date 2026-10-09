import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    reporters: [
      "default",
      ["junit", { outputFile: process.env["JUNIT_REPORT_PATH"] || "reports/junit-unit.xml" }],
    ],
    coverage: {
      reportsDirectory: "coverage",
      reportOnFailure: true,
    },
  },
});
