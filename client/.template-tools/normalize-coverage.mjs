import { readFile, writeFile } from "node:fs/promises";

// Coverage consumers need source paths rather than temporary Angular bundle paths.
for (const [file, pattern, replacement] of [
  ["coverage/lcov.info", /^SF:dist\/test-out\/[^/]+\//gm, "SF:"],
  ["coverage/cobertura-coverage.xml", /filename="dist\/test-out\/[^/]+\//g, 'filename="'],
]) {
  const content = await readFile(file, "utf8");
  await writeFile(file, content.replace(pattern, replacement));
}
