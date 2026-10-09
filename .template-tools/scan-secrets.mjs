import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Reports retain location/rule metadata only. Never upload scanner snippets,
// matched values, source lines, or complete Git commit messages.
const mode = process.argv[2];
if (!["betterleaks", "trivy", "history"].includes(mode)) {
  throw new Error("expected betterleaks, trivy, or history");
}
const report = `reports/${mode === "history" ? "betterleaks-history" : mode === "trivy" ? "trivy-secrets" : "betterleaks"}.json`;
const temporary = await mkdtemp(join(tmpdir(), "secret-scan-"));
const raw = join(temporary, "findings.json");
const pick = (value, keys) =>
  Object.fromEntries(
    keys.filter((key) => value[key] !== undefined).map((key) => [key, value[key]]),
  );
await mkdir("reports", { recursive: true });
await rm(report, { force: true });
try {
  const command = mode === "trivy" ? "trivy" : "betterleaks";
  const args =
    mode === "trivy"
      ? [
          "fs",
          "--scanners",
          "secret",
          // Secret matching needs neither Maven resolution nor advisory databases.
          "--offline-scan",
          "--skip-db-update",
          "--skip-java-db-update",
          "--skip-check-update",
          "--disable-telemetry",
          "--skip-version-check",
          "--server",
          "",
          "--exit-code",
          "1",
          "--format",
          "json",
          "--output",
          raw,
          ".",
        ]
      : // Betterleaks 1.x: report flags and explicit offline credential validation.
        // https://github.com/betterleaks/betterleaks/blob/v1.6.1/cmd/root.go
        [
          mode === "history" ? "git" : "dir",
          ".",
          "--redact=100",
          "--validation=false",
          "--exit-code",
          "1",
          "--report-format",
          "json",
          "--report-path",
          raw,
        ];
  // Suppress raw tool output; even diagnostic logs may contain discovered data.
  const result = spawnSync(command, args, { stdio: "ignore" });
  if (result.error || result.signal || ![0, 1].includes(result.status)) {
    throw new Error(`${command} failed to complete (status ${result.status})`);
  }
  const source = JSON.parse(await readFile(raw, "utf8"));
  let sanitized;
  if (mode === "trivy") {
    if (
      !Number.isInteger(source.SchemaVersion) ||
      (source.Results != null && !Array.isArray(source.Results))
    ) {
      throw new Error("unexpected Trivy report format");
    }
    sanitized = {
      SchemaVersion: source.SchemaVersion,
      Results: (source.Results || []).map((entry) => ({
        Target: entry.Target,
        Secrets: (entry.Secrets || []).map((finding) =>
          pick(finding, ["RuleID", "Category", "Severity", "Title", "StartLine", "EndLine"]),
        ),
      })),
    };
  } else {
    // Go's encoder emits null for a nil finding slice on a clean scan.
    if (source !== null && !Array.isArray(source))
      throw new Error("unexpected Betterleaks report format");
    sanitized = (source || []).map((finding) =>
      pick(finding, [
        "RuleID",
        "Description",
        "File",
        "StartLine",
        "EndLine",
        "StartColumn",
        "EndColumn",
        "Commit",
      ]),
    );
  }
  await writeFile(report, `${JSON.stringify(sanitized, null, 2)}\n`, { mode: 0o600 });
  console.log(`Redacted ${command} report written to ${report}; scanner status ${result.status}.`);
  process.exitCode = result.status;
} catch {
  console.error("Secret scan or report redaction failed; no unredacted report is retained.");
  process.exitCode = 1;
} finally {
  await rm(temporary, { recursive: true, force: true });
}
