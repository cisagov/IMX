export class ExternalReference {
  source_name: string;
  description: string;
  url: string;
  hashes: Record<string, string>;
  external_id: string;

  constructor(
    source_name?: string,
    description?: string,
    url?: string,
    hashes?: Record<string, string>,
    external_id?: string,
  ) {
    this.source_name = source_name || "";
    this.description = description || "";
    this.url = url || "";
    this.hashes = hashes || {};
    this.external_id = external_id || "";
  }

  getGranularMarkingSelectors(): string[] {
    let selectors = [];
    if (this.source_name) {
      selectors.push("source_name");
    }
    if (this.description) {
      selectors.push("description");
    }
    if (this.url) {
      selectors.push("url");
    }
    if (this.hashes) {
      selectors.push("hashes");
    }
    if (this.external_id) {
      selectors.push("externalId");
    }
    return selectors;
  }
}
