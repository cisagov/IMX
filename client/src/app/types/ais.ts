import { PublishRoot, readTaxiiCollections } from "./api";
import { isJsonObject } from "./domain";

export type AisRootConfig = Omit<PublishRoot, "childRoot">;

export interface AisProxyConfig {
  url?: string;
  roots?: AisRootConfig[];
}

/** AIS_URL supplies the base path; collection identifiers come from deployment config. */
export function aisPublishRoots(proxyUrl: unknown, catalog: unknown): PublishRoot[] {
  if (typeof proxyUrl !== "string" || proxyUrl.trim() === "" || !Array.isArray(catalog)) {
    return [];
  }
  let base: URL;
  try {
    base = new URL(proxyUrl);
  } catch {
    return [];
  }
  if (
    !["http:", "https:"].includes(base.protocol) ||
    base.username ||
    base.password ||
    base.search ||
    base.hash
  ) {
    return [];
  }
  const path = base.pathname;
  let pathEnd = path.length;
  while (pathEnd > 0 && path[pathEnd - 1] === "/") pathEnd--;
  base.pathname = `${path.slice(0, pathEnd)}/`;
  const roots: PublishRoot[] = [];
  for (const value of catalog) {
    if (!isJsonObject(value)) return [];
    const apiPath = value["apiPath"];
    const title = value["title"];
    const description = value["description"];
    const collections = readTaxiiCollections(value);
    if (
      typeof apiPath !== "string" ||
      !apiPath.trim() ||
      [".", ".."].includes(apiPath) ||
      /[\\/?#]/.test(apiPath) ||
      typeof title !== "string" ||
      !title.trim() ||
      (description !== undefined && typeof description !== "string") ||
      !collections ||
      collections.some((collection) => !collection.id.trim()) ||
      roots.some((root) => root.apiPath === apiPath)
    ) {
      return [];
    }
    roots.push({
      apiPath,
      title,
      ...(description === undefined ? {} : { description }),
      childRoot: new URL(`${encodeURIComponent(apiPath)}/`, base).href,
      collections: collections.map((collection) => ({ ...collection })),
    });
  }
  return roots;
}
