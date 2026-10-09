import type { FormModel } from "../dynamic-form-component/form-model";
import type { JsonObject, JsonValue } from "./domain";
import { isStixObject, type StixObject } from "./stix";

/** Copy serializable data without leaking form methods or service instances. */
function jsonValue(value: unknown): JsonValue | undefined {
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map((entry) => jsonValue(entry) ?? null);
  if (typeof value !== "object") return undefined;
  const result: JsonObject = {};
  for (const [key, entry] of Object.entries(value)) {
    if (key === "stixService") continue;
    const copied = jsonValue(entry);
    if (copied !== undefined) result[key] = copied;
  }
  return result;
}

/** The editor keeps extension rows; the wire format uses an extension dictionary. */
export function serializeFormModel(model: FormModel): StixObject {
  const payload = jsonValue(model);
  if (!isStixObject(payload))
    throw new Error("A STIX object requires a type and id before submission");
  const extensions: Record<string, JsonObject> = {};
  for (const row of model.getExtensions()) {
    const serialized = jsonValue(row);
    if (!serialized || typeof serialized !== "object" || Array.isArray(serialized)) continue;
    for (const [key, value] of Object.entries(serialized)) {
      if (!value || typeof value !== "object" || Array.isArray(value)) continue;
      if (key === "x509_v3_extensions") {
        payload[key] = value;
      } else if (key.startsWith("extension-definition") || key.endsWith("-ext")) {
        extensions[key] = { ...value };
        if (value["extension_type"] === "property-extension") {
          for (const [property, propertyValue] of Object.entries(serialized)) {
            if (
              property !== key &&
              !["extension_id", "extension_type", "extensions"].includes(property)
            ) {
              extensions[key][property] = propertyValue;
            }
          }
        }
      }
    }
  }
  if (Object.keys(extensions).length) payload.extensions = extensions;
  else delete payload.extensions;
  return payload;
}
