import { JsonObject, JsonValue } from "../types/domain";
import { StixService } from "../stix-service.service";

export class Content {
  lang: string;
  fields: JsonObject;

  contentType = "";
  contentValue: JsonValue = "";
  fieldName: string;

  constructor(lang?: string, fieldName?: string, fields?: JsonObject) {
    this.lang = lang || "";
    this.fieldName = fieldName || "";
    this.fields = fields || {};
  }

  getGranularMarkingSelectors(): string[] {
    let selectors = [];
    if (this.contentType) {
      selectors.push("contentType");
    }
    if (this.contentValue) {
      selectors.push("contentValue");
    }
    return selectors;
  }

  populateFromJSON(_componentData: any, _stixService: StixService): void {}

  toString(): string {
    const contents: Record<string, JsonObject> = {};
    for (const [field, value] of Object.entries(this.fields)) {
      const separator = field.indexOf("] ");
      if (separator < 0) continue;
      const lang = field.slice(0, separator).replace(/^\[/, "").trim();
      const property = field.slice(separator + 2).trim();
      if (!lang || !property) continue;
      (contents[lang] ??= {})[property] = value;
    }
    // The caller embeds the language properties in its existing contents object.
    return JSON.stringify(contents).slice(1, -1);
  }
}
