import type { StixObject } from "./stix";

export interface GuidedStixObject extends StixObject {
  pattern?: string;
  tlp?: string;
  checked?: boolean;
  stixId?: string;
}

/** Convert the simple equality patterns supported by the guided observable editor. */
export function observableFromIndicator(indicator: GuidedStixObject): GuidedStixObject | undefined {
  if (!indicator.pattern) return undefined;
  const suffix = indicator.id.split("--")[1];
  if (!suffix) return undefined;
  const body = indicator.pattern.trim().replace(/^\[/, "").replace(/\]$/, "");
  const simple = /^([a-z][a-z0-9-]*):([A-Za-z]+)\s*=\s*'((?:\\.|[^'\\])*)'$/.exec(body);
  const decode = (value: string) => value.replace(/\\(['\\])/g, "$1");
  const common = {
    spec_version: indicator.spec_version,
    ...(indicator.tlp ? { tlp: indicator.tlp } : {}),
  };
  if (simple && simple[1] !== "file") {
    return {
      ...common,
      id: `${simple[1]}--${suffix}`,
      type: simple[1],
      [simple[2]]: decode(simple[3]),
    };
  }
  const hashes: Record<string, string> = {};
  // Split only separators outside quoted values by consuming each complete equality.
  const expression = body.replace(/^\(/, "").replace(/\)$/, "");
  const hashClause =
    /file:hashes\.(?:'([A-Za-z0-9-]+)'|([A-Za-z0-9-]+))\s*=\s*'((?:\\.|[^'\\])*)'/gy;
  let position = 0;
  while (position < expression.length) {
    hashClause.lastIndex = position;
    const match = hashClause.exec(expression);
    if (!match) return undefined;
    hashes[match[1] ?? match[2]] = decode(match[3]);
    position = hashClause.lastIndex;
    if (position === expression.length) break;
    const separator = /^\s+OR\s+/.exec(expression.slice(position));
    if (!separator) return undefined;
    position += separator[0].length;
    if (position === expression.length) return undefined;
  }
  if (!Object.keys(hashes).length) return undefined;
  return { ...common, id: `file--${suffix}`, type: "file", hashes };
}
