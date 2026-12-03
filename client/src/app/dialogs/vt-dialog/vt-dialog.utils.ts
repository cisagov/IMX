import { COUNTRIES } from "@app/models/countries";
import type {
  IndicatorType,
  VtDomainResult,
  VtHashResult,
  VtIpResult,
  VtUrlResult,
} from "./vt-dialog.types";

// Pure helpers for the VirusTotal dialog: no component state, safe to call from anywhere.

// ─── Input parsing ─────────────────────────────────────────────────────────────

export function validateAndClassifyInputs(text: string): {
  ips: string[];
  ipv4: string[];
  ipv6: string[];
  hashes: string[];
  domains: string[];
  urls: string[];
  invalid: string[];
  cidr: string[];
  hasMixed: boolean;
} {
  const ipv4Regex =
    /^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/;
  const ipv6Regex =
    /^(([0-9a-fA-F]{1,4}:){7,7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:)|fe80:(:[0-9a-fA-F]{0,4}){0,4}%[0-9a-zA-Z]{1,}|::(ffff(:0{1,4}){0,1}:){0,1}((25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])\.){3,3}(25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])|([0-9a-fA-F]{1,4}:){1,4}:((25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])\.){3,3}(25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9]))$/;
  const hashRegex = /^[a-fA-F0-9]{32}$|^[a-fA-F0-9]{40}$|^[a-fA-F0-9]{64}$/;
  const domainRegex = /^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$/;
  const cidrRegex = /\/\d{1,3}$/;

  const ips: string[] = [];
  const ipv4: string[] = [];
  const ipv6: string[] = [];
  const hashes: string[] = [];
  const domains: string[] = [];
  const urls: string[] = [];
  const invalid: string[] = [];
  const cidr: string[] = [];

  const lines = text.split(/\r?\n/);

  lines.forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed) return;

    // Classify canonical values without rewriting URL paths or IPv6 brackets.
    // Defanged or free-form inputs fall through to server extraction.
    let isUrl = false;
    try {
      const url = new URL(trimmed);
      isUrl =
        ["http:", "https:", "ftp:", "ftps:"].includes(url.protocol) &&
        !!url.hostname &&
        trimmed.includes("://") &&
        !/\s/.test(trimmed);
    } catch {
      // Other indicator types are not URLs.
    }

    if (isUrl) {
      urls.push(trimmed);
    } else if (cidrRegex.test(trimmed)) {
      cidr.push(trimmed);
    } else if (ipv4Regex.test(trimmed)) {
      ips.push(trimmed);
      ipv4.push(trimmed);
    } else if (ipv6Regex.test(trimmed)) {
      ips.push(trimmed);
      ipv6.push(trimmed);
    } else if (hashRegex.test(trimmed)) {
      hashes.push(trimmed);
    } else if (domainRegex.test(trimmed)) {
      domains.push(trimmed.toLowerCase());
    } else {
      invalid.push(trimmed);
    }
  });

  const uniqueIps = [...new Set(ips)];
  const uniqueIpv4 = [...new Set(ipv4)];
  const uniqueIpv6 = [...new Set(ipv6)];
  const uniqueHashes = [...new Set(hashes)];
  const uniqueDomains = [...new Set(domains)];
  const uniqueUrls = [...new Set(urls)];
  const hasMixed = uniqueIps.length > 0 && uniqueHashes.length > 0;

  return {
    ips: uniqueIps,
    ipv4: uniqueIpv4,
    ipv6: uniqueIpv6,
    hashes: uniqueHashes,
    domains: uniqueDomains,
    urls: uniqueUrls,
    invalid,
    cidr,
    hasMixed,
  };
}

export function cleanFilenames(names: string[]): string[] {
  let cleaned = stripDirectoryPaths(names);

  cleaned = filterCorruptedFilenames(cleaned);

  cleaned = [...new Set(cleaned)];

  return cleaned;
}

export function stripDirectoryPaths(names: string[]): string[] {
  return names.map((name) => {
    let filename = name;

    if (filename.includes("/")) {
      const splitArr = filename.split("/");
      filename = splitArr[splitArr.length - 1];
    }

    if (filename.includes("\\")) {
      const splitArr = filename.split("\\");
      filename = splitArr[splitArr.length - 1];
    }

    return filename;
  });
}

export function filterCorruptedFilenames(names: string[]): string[] {
  return names.filter((name) => {
    // 1. Exclude Unicode replacement character (U+FFFD) - definite encoding error
    if (name.includes("�")) {
      return false;
    }

    // 2. Exclude multiple consecutive question marks (3+) - likely encoding error
    if (name.includes("???")) {
      return false;
    }

    // 3. Exclude C1 control characters (0x80-0x9f) - common in mojibake
    // These are control characters that shouldn't appear in legitimate filenames
    for (let i = 0; i < name.length; i++) {
      const code = name.codePointAt(i);
      if (code !== undefined && code >= 0x80 && code <= 0x9f) {
        return false;
      }
    }

    // 4. Detect mojibake pattern: accented letter followed by currency symbol
    // Pattern from ftfy library - this virtually never occurs in legitimate filenames
    const mojibakePattern = /[àáâãäåæçèéêëìíîïðñòóôõöøùúûüýþÿ][¢£¥€]/i;
    if (mojibakePattern.test(name)) {
      return false;
    }

    // 5. Check for "bad" characters that are ~100% mojibake indicators (from ftfy)
    // These characters rarely appear in legitimate filenames but are common in mojibake
    const badMojibakeChars = /[¦¨¯´¸¼½¾]/;
    if (badMojibakeChars.test(name)) {
      return false;
    }

    // 6. Check for Greek letters mixed with Latin (strong mojibake indicator)
    // Greek letters should not appear in typical filenames
    const greekLetters = /[Α-Ωα-ω]/;
    if (greekLetters.test(name)) {
      return false;
    }

    // 7. Check for multiple different Latin-1 special characters (mojibake pattern)
    // Count distinct special chars like ¥, ¬, ¡, ¿, etc.
    const specialChars = name.match(/[¡¢£¤¥¦§¨©ª«¬®¯°±²³´µ¶·¸¹º»¼½¾¿]/g);
    if (specialChars && specialChars.length >= 3) {
      return false;
    }

    return true;
  });
}

// ─── Indicator classification ──────────────────────────────────────────────────

export function getHashType(hash: string): string {
  const length = hash.length;
  switch (length) {
    case 32:
      return "MD5";
    case 40:
      return "SHA-1";
    case 64:
      return "SHA-256";
    case 128:
      return "SHA-512";
    default:
      return "Hash";
  }
}

export function detectIpType(ip: string): "ipv4-addr" | "ipv6-addr" {
  return ip.includes(":") ? "ipv6-addr" : "ipv4-addr";
}

export function indicatorTypeBadge(type: IndicatorType, value: string): string {
  switch (type) {
    case "hash":
      return getHashType(value);
    case "ip":
      return detectIpType(value) === "ipv6-addr" ? "IPv6" : "IPv4";
    case "domain":
      return "Domain";
    case "url":
      return "URL";
    default:
      return "Other";
  }
}

/** Bootstrap badge colour for the indicator pill, mirroring the Details tab: blue for the
 *  hash and IP pills, cyan for domain and URL, grey for the catch-all group. */
export function indicatorTypeBadgeClass(type: IndicatorType): string {
  switch (type) {
    case "hash":
    case "ip":
      return "bg-primary";
    case "domain":
    case "url":
      return "bg-info";
    default:
      return "bg-secondary";
  }
}

export function getDetectionCategory(result: string | null | undefined, category?: string): string {
  if (category) {
    const lowerCategory = category.toLowerCase();
    if (
      lowerCategory === "harmless" ||
      lowerCategory === "undetected" ||
      lowerCategory === "unrated"
    ) {
      return "clean";
    }
    if (lowerCategory === "suspicious") {
      return "suspicious";
    }
    if (lowerCategory === "malicious") {
      return "malicious";
    }
    if (
      lowerCategory === "type-unsupported" ||
      lowerCategory === "timeout" ||
      lowerCategory === "failure"
    ) {
      return "error";
    }
  }

  if (!result) {
    return "clean";
  }

  const lowerResult = result.toLowerCase();
  if (lowerResult === "clean" || lowerResult === "undetected" || lowerResult === "unrated") {
    return "clean";
  }

  if (lowerResult === "suspicious") {
    return "suspicious";
  }

  if (
    lowerResult.includes("unable") ||
    lowerResult.includes("unsupported") ||
    lowerResult.includes("timeout") ||
    lowerResult.includes("failure")
  ) {
    return "error";
  }

  return "malicious";
}

export function getDetectionDisplayText(
  result: string | null | undefined,
  category?: string,
): string {
  if (result) {
    return result;
  }
  if (category) {
    const lowerCategory = category.toLowerCase();
    if (lowerCategory === "type-unsupported") {
      return "Unsupported";
    }
    if (lowerCategory === "timeout") {
      return "Timeout";
    }
    if (lowerCategory === "failure") {
      return "Failed";
    }
    if (lowerCategory === "unrated") {
      return "Unrated";
    }
    if (lowerCategory === "harmless" || lowerCategory === "undetected") {
      return "Clean";
    }
  }
  return "Clean";
}

// ─── Badge classes ─────────────────────────────────────────────────────────────

type AnalysisStats = {
  malicious?: number;
  suspicious?: number;
  undetected?: number;
  harmless?: number;
};

export function getDetectionBadgeClass(stats: AnalysisStats): string {
  if ((stats.malicious || 0) > 0) return "badge bg-danger";
  if ((stats.suspicious || 0) > 0) return "badge bg-warning text-dark";
  return "badge bg-success";
}

/** e.g. "0/92 detections (1 suspicious)"; the count is malicious-only, matching VT's score */
export function getDetectionBadgeText(stats: AnalysisStats): string {
  const malicious = stats.malicious || 0;
  const suspicious = stats.suspicious || 0;
  const total = malicious + suspicious + (stats.undetected || 0) + (stats.harmless || 0);
  const text = `${malicious}/${total} detections`;
  return suspicious > 0 ? `${text} (${suspicious} suspicious)` : text;
}

export function getIdsSeverityBadgeClass(severity: string): string {
  switch (severity?.toLowerCase()) {
    case "high":
      return "badge bg-danger";
    case "medium":
      return "badge bg-warning text-dark";
    case "low":
      return "badge bg-info text-dark";
    case "info":
      return "badge bg-secondary";
    default:
      return "badge bg-secondary";
  }
}

export function getSigmaSeverityBadgeClass(level: string): string {
  switch (level?.toLowerCase()) {
    case "critical":
      return "badge bg-danger";
    case "high":
      return "badge bg-danger";
    case "medium":
      return "badge bg-warning text-dark";
    case "low":
      return "badge bg-info text-dark";
    case "informational":
      return "badge bg-secondary";
    default:
      return "badge bg-secondary";
  }
}

export function consoleLevelBadgeClass(level: string): string {
  switch (level) {
    case "error":
      return "bg-danger";
    case "warning":
      return "bg-warning text-dark";
    default:
      return "bg-secondary";
  }
}

// ─── Rules ─────────────────────────────────────────────────────────────────────

export function extractRevFromRuleRaw(ruleRaw: string): number {
  if (!ruleRaw) return 0;
  const match = ruleRaw.match(/rev[:\s]*(\d+)/);
  return match ? parseInt(match[1], 10) : 0;
}

export function formatSigmaRuleForCopy(rule: any): string {
  const lines: string[] = [];
  if (rule.rule_title) lines.push(`Title: ${rule.rule_title}`);
  if (rule.rule_level) lines.push(`Level: ${rule.rule_level}`);
  if (rule.rule_author) lines.push(`Author: ${rule.rule_author}`);
  if (rule.rule_description) lines.push(`Description: ${rule.rule_description}`);
  if (rule.rule_source) lines.push(`Source: ${rule.rule_source}`);
  if (rule.source_category) lines.push(`Category: ${rule.source_category}`);
  if (rule.rule_id) lines.push(`Rule ID: ${rule.rule_id}`);
  if (rule.match_context?.length) {
    lines.push("");
    lines.push("Match Context:");
    for (const ctx of rule.match_context) {
      if (ctx.values) {
        for (const [key, value] of Object.entries(ctx.values)) {
          lines.push(`  ${key}: ${value}`);
        }
      }
    }
  }
  return lines.join("\n");
}

// ─── Hash results ──────────────────────────────────────────────────────────────

export function getIdsResults(result: VtHashResult | undefined): any[] {
  const raw = result?.hashResult?.data?.attributes?.crowdsourced_ids_results ?? [];

  // Deduplicate by rule_id — keep latest rev, merge all alert_context
  const ruleMap = new Map<string, any>();
  for (const rule of raw) {
    const id = rule.rule_id;
    if (!id) continue;
    if (ruleMap.has(id)) {
      const existing = ruleMap.get(id);
      const newContexts = rule.alert_context ?? [];
      existing.alert_context = [...(existing.alert_context ?? []), ...newContexts];
      const existingRev = extractRevFromRuleRaw(existing.rule_raw);
      const newRev = extractRevFromRuleRaw(rule.rule_raw);
      if (newRev > existingRev) {
        existing.rule_raw = rule.rule_raw;
      }
    } else {
      ruleMap.set(id, { ...rule, alert_context: [...(rule.alert_context ?? [])] });
    }
  }
  return Array.from(ruleMap.values());
}

export function getSigmaRules(result: VtHashResult | undefined): any[] {
  const raw = result?.hashResult?.data?.attributes?.sigma_analysis_results ?? [];

  // Deduplicate by rule_id — merge all match_context
  const ruleMap = new Map<string, any>();
  for (const rule of raw) {
    const id = rule.rule_id;
    if (!id) continue;
    if (ruleMap.has(id)) {
      const existing = ruleMap.get(id);
      const newContexts = rule.match_context ?? [];
      existing.match_context = [...(existing.match_context ?? []), ...newContexts];
    } else {
      ruleMap.set(id, { ...rule, match_context: [...(rule.match_context ?? [])] });
    }
  }
  return Array.from(ruleMap.values());
}

/** Engine results ordered malicious → suspicious → error → clean, then by engine name. */
export function getSortedDetections(result: VtHashResult | undefined): any[] {
  if (!result?.hashResult?.data?.attributes?.last_analysis_results) {
    return [];
  }

  const results = Object.entries(result.hashResult.data.attributes.last_analysis_results).map(
    ([key, value]: [string, any]) => ({
      key,
      value,
    }),
  );

  const categoryPriority: Record<string, number> = {
    malicious: 0,
    suspicious: 1,
    error: 2,
    clean: 3,
  };

  return results.sort((a, b) => {
    const catA = getDetectionCategory(a.value?.result, a.value?.category);
    const catB = getDetectionCategory(b.value?.result, b.value?.category);
    const priorityA = categoryPriority[catA] ?? 3;
    const priorityB = categoryPriority[catB] ?? 3;

    if (priorityA !== priorityB) {
      return priorityA - priorityB;
    }
    return (a.value?.engine_name || a.key).localeCompare(b.value?.engine_name || b.key);
  });
}

/** Merges the MITRE tactics/techniques of every sandbox source across the given results,
 *  deduplicated by id. */
export function aggregateTtps(results: Iterable<VtHashResult | undefined>): any[] {
  const tacticsMap = new Map<string, any>();

  for (const vtResult of results) {
    if (!vtResult?.ttpResult?.data) continue;

    Object.values(vtResult.ttpResult.data).forEach((source: any) => {
      if (!source?.tactics?.length) return;

      source.tactics.forEach((tactic: any) => {
        if (!tactic.id) return;

        if (!tacticsMap.has(tactic.id)) {
          tacticsMap.set(tactic.id, {
            id: tactic.id,
            name: tactic.name,
            techniques: new Map<string, any>(),
          });
        }

        const existingTactic = tacticsMap.get(tactic.id);
        if (existingTactic && tactic.techniques?.length) {
          tactic.techniques.forEach((technique: any) => {
            if (technique.id && !existingTactic.techniques.has(technique.id)) {
              existingTactic.techniques.set(technique.id, {
                id: technique.id,
                name: technique.name,
              });
            }
          });
        }
      });
    });
  }

  return Array.from(tacticsMap.values()).map((tactic) => ({
    id: tactic.id,
    name: tactic.name,
    techniques: Array.from(tactic.techniques.values()),
  }));
}

// ─── WHOIS records ─────────────────────────────────────────────────────────────

export function getWhoisOrganization(record: any): string {
  const map = record.attributes?.whois_map || {};
  return (
    map["org-name"] ||
    map["OrgName"] ||
    map["descr"] ||
    map["Organization"] ||
    map["organisation"] ||
    ""
  );
}

export function getWhoisEmail(record: any): string {
  const map = record.attributes?.whois_map || {};
  return (
    map["OrgAbuseEmail"] ||
    map["abuse-mailbox"] ||
    map["OrgTechEmail"] ||
    map["e-mail"] ||
    map["Email"] ||
    ""
  );
}

export function getWhoisRawText(record: any): string {
  const map = record.attributes?.whois_map;
  if (!map) return "";
  return Object.entries(map)
    .map(([key, value]) => `${key}: ${value}`)
    .join("\n");
}

// ─── URL results ───────────────────────────────────────────────────────────────

export function getUrlAttributes(result: VtUrlResult | undefined): any {
  return result?.urlResult?.data?.attributes ?? null;
}

export function getUrlDetectionResults(result: VtUrlResult | undefined): any[] {
  const attrs = getUrlAttributes(result);
  if (!attrs?.last_analysis_results) return [];
  return Object.entries(attrs.last_analysis_results)
    .map(([engine, data]: [string, any]) => ({ engine, ...data }))
    .sort((a, b) => {
      const order: any = { malicious: 0, suspicious: 1, harmless: 2, undetected: 3 };
      return (order[a.category] ?? 4) - (order[b.category] ?? 4);
    });
}

export function getUrlAnalysisStats(result: VtUrlResult | undefined): {
  malicious: number;
  suspicious: number;
  harmless: number;
  undetected: number;
  timeout: number;
} {
  const stats = getUrlAttributes(result)?.last_analysis_stats ?? {};
  return {
    malicious: stats.malicious ?? 0,
    suspicious: stats.suspicious ?? 0,
    harmless: stats.harmless ?? 0,
    undetected: stats.undetected ?? 0,
    timeout: stats.timeout ?? 0,
  };
}

export function getUrlTotalEngines(result: VtUrlResult | undefined): number {
  const s = getUrlAnalysisStats(result);
  return s.malicious + s.suspicious + s.harmless + s.undetected + s.timeout;
}

export function getUrlFinalUrl(result: VtUrlResult | undefined): string {
  return getUrlAttributes(result)?.last_final_url || result?.url || "";
}

export function getUrlHostname(result: VtUrlResult | undefined): string {
  try {
    return new URL(getUrlFinalUrl(result)).hostname;
  } catch {
    return "";
  }
}

/** Serving IP from the servingIp relation, falling back to the URL report's own field. */
export function getUrlServingIp(result: VtUrlResult | undefined): string {
  const relData = result?.relations?.servingIp?.data?.data;
  return (
    relData?.id ||
    relData?.attributes?.ip_address ||
    getUrlAttributes(result)?.last_serving_ip_address ||
    ""
  );
}

export function getUrlCountry(result: VtUrlResult | undefined): string {
  const servingCountry = result?.relations?.servingIp?.data?.data?.attributes?.country;
  return countryCodeToName(servingCountry || getUrlAttributes(result)?.proxy_country);
}

export function getUrlSubmittedHost(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

export function isIpHostedUrl(url: string): boolean {
  const host = getUrlSubmittedHost(url);
  return /^(?:\d{1,3}\.){3}\d{1,3}$/.test(host) || host.startsWith("[");
}

// ─── Intel summary ─────────────────────────────────────────────────────────────

/** Plain-text analyst summary of every indicator with VT data, plus aggregated ATT&CK patterns. */
export function buildIntelSummaryText(results: {
  ip: Map<string, VtIpResult>;
  domain: Map<string, VtDomainResult>;
  url: Map<string, VtUrlResult>;
  hash: Map<string, VtHashResult>;
}): string {
  const lines: string[] = [];

  for (const [ip, vtResult] of results.ip) {
    if (!vtResult?.hasData) continue;
    const attrs = vtResult.ipResult?.data?.attributes;

    const maliciousCount = attrs?.last_analysis_stats?.malicious || 0;
    let vendorNote = "";
    if (maliciousCount > 0) {
      vendorNote = `flagged as malicious by ${maliciousCount} third party security vendor${maliciousCount !== 1 ? "s" : ""}`;
    } else if (attrs?.last_analysis_stats) {
      vendorNote = "not flagged as malicious by third party security vendors";
    }

    lines.push(`IP Address: ${ip}`);
    lines.push(`Geolocation: ${countryCodeToName(attrs?.country) || "N/A"}`);
    lines.push(`Organization: ${attrs?.as_owner || ""}`);
    lines.push(`Domains Hosted:`);
    lines.push(`pDNS Resolutions:`);
    lines.push(`JARM fingerprint: ${attrs?.jarm || "N/A"}`);
    lines.push(`Activity: ${vendorNote}`);
    lines.push("");
  }

  for (const [domain, vtResult] of results.domain) {
    if (!vtResult?.hasData) continue;
    const attrs = vtResult.domainResult?.data?.attributes;

    const maliciousCount = attrs?.last_analysis_stats?.malicious || 0;
    let vendorNote = "";
    if (maliciousCount > 0) {
      vendorNote = `flagged as malicious by ${maliciousCount} third party security vendor${maliciousCount !== 1 ? "s" : ""}`;
    } else if (attrs?.last_analysis_stats) {
      vendorNote = "not flagged as malicious by third party security vendors";
    }

    const aRecords = (attrs?.last_dns_records ?? [])
      .filter((r: any) => r.type === "A")
      .map((r: any) => r.value)
      .join(", ");

    lines.push(`Domain: ${domain}`);
    lines.push(`Host IP: ${aRecords}`);
    lines.push(`Created Date: ${formatIsoDate(attrs?.creation_date)}`);
    lines.push(`Registrant:`);
    lines.push(`JARM Fingerprint: ${attrs?.jarm || "N/A"}`);
    lines.push(`Activity: ${vendorNote}`);
    lines.push("");
  }

  for (const [url, vtResult] of results.url) {
    if (!vtResult?.hasData) continue;

    const maliciousCount = getUrlAnalysisStats(vtResult).malicious;
    let vendorNote = "";
    if (maliciousCount > 0) {
      vendorNote = `flagged as malicious by ${maliciousCount} third party security vendor${maliciousCount !== 1 ? "s" : ""}`;
    } else if (getUrlTotalEngines(vtResult) > 0) {
      vendorNote = "not flagged as malicious by third party security vendors";
    }

    lines.push(`URL: ${url}`);

    if (isIpHostedUrl(url)) {
      lines.push(`Geolocation: ${getUrlCountry(vtResult) || "N/A"}`);
      lines.push(
        `Organization: ${vtResult.relations?.servingIp?.data?.data?.attributes?.as_owner || ""}`,
      );
      lines.push(`Domains Hosted:`);
      lines.push(`pDNS Resolutions:`);
      lines.push(
        `JARM fingerprint: ${vtResult.relations?.servingIp?.data?.data?.attributes?.jarm || "N/A"}`,
      );
    } else {
      const hostAttrs = vtResult.relations?.hostDomain?.data?.data?.attributes;
      lines.push(`Host IP: ${getUrlServingIp(vtResult)}`);
      lines.push(`Created Date: ${formatIsoDate(hostAttrs?.creation_date)}`);
      lines.push(`Registrant:`);
      lines.push(`JARM Fingerprint: ${hostAttrs?.jarm || "N/A"}`);
    }

    lines.push(`Activity: ${vendorNote}`);
    lines.push("");
  }

  for (const [hash, vtResult] of results.hash) {
    if (!vtResult?.hasData) continue;
    const attrs = vtResult.hashResult?.data?.attributes;

    const sha256 = attrs?.sha256 || hash;
    lines.push(`File: [SHA256: ${sha256.toUpperCase()}]`);
    const cleanedNames = cleanFilenames(attrs?.names || []);
    lines.push(`File Name: ${cleanedNames.join(", ") || ""}`);
    lines.push(`File Type: ${attrs?.type_description || attrs?.type_tags?.join(", ") || ""}`);

    const detections = getSortedDetections(vtResult);
    const maliciousResults = detections
      .filter((d) => getDetectionCategory(d.value?.result, d.value?.category) === "malicious")
      .map((d) => d.value?.result)
      .filter((r) => r && r.toLowerCase() !== "malicious");
    const uniqueDetections = [...new Set(maliciousResults)];
    lines.push(`Detection: ${uniqueDetections.join("; ")}`);

    const activityParts: string[] = [];
    const trustedOrg = attrs?.trusted_verdict?.organization;
    if (trustedOrg) {
      activityParts.push(`This file is published by a renown company (${trustedOrg})`);
    }
    const hashMaliciousCount = attrs?.last_analysis_stats?.malicious || 0;
    if (hashMaliciousCount > 0) {
      activityParts.push(
        `flagged as malicious by ${hashMaliciousCount} third party security vendor${hashMaliciousCount !== 1 ? "s" : ""}`,
      );
    } else if (attrs?.last_analysis_stats) {
      activityParts.push("not flagged as malicious by security vendors");
    }
    lines.push(`Activity: ${activityParts.join(", ")}`);

    const sigmaOrder = ["critical", "high", "medium"];
    const sigmaRules = getSigmaRules(vtResult)
      .filter((r: any) => sigmaOrder.includes(r.rule_level?.toLowerCase()))
      .sort(
        (a: any, b: any) =>
          sigmaOrder.indexOf(a.rule_level?.toLowerCase()) -
          sigmaOrder.indexOf(b.rule_level?.toLowerCase()),
      )
      .slice(0, 100);
    if (sigmaRules.length > 0) {
      lines.push(`Sigma Rules:`);
      for (const rule of sigmaRules) {
        lines.push(`- ${rule.rule_title}`);
      }
    }

    const idsOrder = ["high", "medium"];
    const idsRules = getIdsResults(vtResult)
      .filter((r: any) => idsOrder.includes(r.alert_severity?.toLowerCase()))
      .sort(
        (a: any, b: any) =>
          idsOrder.indexOf(a.alert_severity?.toLowerCase()) -
          idsOrder.indexOf(b.alert_severity?.toLowerCase()),
      )
      .slice(0, 100);
    if (idsRules.length > 0) {
      lines.push(`IDS Rules:`);
      for (const rule of idsRules) {
        lines.push(`- ${rule.rule_msg}`);
      }
    }

    lines.push("");
  }

  // Append aggregated Attack Patterns across all hashes
  const allTtps = aggregateTtps(results.hash.values());
  if (allTtps.length > 0) {
    lines.push("");
    lines.push("Attack Patterns:");
    for (const tactic of allTtps) {
      for (const tech of tactic.techniques || []) {
        lines.push(`${tactic.name} / ${tech.name} [${tech.id}] (ENT)`);
      }
    }
  }

  return lines.join("\n").trimEnd();
}

// ─── Formatting ────────────────────────────────────────────────────────────────

export function objectHasKeys(obj: any): boolean {
  return obj && Object.keys(obj).length > 0;
}

export function formatFileSize(bytes: number): string {
  if (bytes === 0) return "0 Bytes";
  const k = 1024;
  const sizes = ["Bytes", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + " " + sizes[i];
}

export function formatLastAnalysisDate(timestamp: number): string {
  const date = new Date(timestamp * 1000);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  const absoluteDate = date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

  let relativeTime: string;
  if (diffDays === 0) {
    relativeTime = "today";
  } else if (diffDays === 1) {
    relativeTime = "1 day ago";
  } else if (diffDays < 30) {
    relativeTime = `${diffDays} days ago`;
  } else if (diffDays < 365) {
    const months = Math.floor(diffDays / 30);
    relativeTime = months === 1 ? "1 month ago" : `${months} months ago`;
  } else {
    const years = Math.floor(diffDays / 365);
    relativeTime = years === 1 ? "1 year ago" : `${years} years ago`;
  }

  return `${absoluteDate} (${relativeTime})`;
}

export function formatWhoisDate(timestamp: number): string {
  if (!timestamp) return "N/A";
  const date = new Date(timestamp * 1000);
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function formatCertificateDN(dn: any): string {
  if (!dn) return "N/A";
  if (typeof dn === "string") return dn;

  const parts: string[] = [];
  if (dn.C) parts.push(`C=${dn.C}`);
  if (dn.ST) parts.push(`ST=${dn.ST}`);
  if (dn.L) parts.push(`L=${dn.L}`);
  if (dn.O) parts.push(`O=${dn.O}`);
  if (dn.OU) parts.push(`OU=${dn.OU}`);
  if (dn.CN) parts.push(`CN=${dn.CN}`);

  return parts.length > 0 ? parts.join(", ") : JSON.stringify(dn);
}

export function formatResolutionDate(timestamp: number | null): string {
  if (!timestamp) return "N/A";
  const date = new Date(timestamp * 1000);
  return date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
}

export function formatVtTimestampUtc(timestamp: number | null | undefined): string {
  if (!timestamp) return "N/A";
  return new Date(timestamp * 1000)
    .toISOString()
    .replace("T", " ")
    .replace(/\.\d{3}Z$/, " UTC");
}

export function formatIsoDate(timestamp: number): string {
  if (!timestamp) return "N/A";
  return new Date(timestamp * 1000).toISOString().slice(0, 10);
}

export function countryCodeToName(code?: string): string {
  if (!code) return "";
  const entry = COUNTRIES.find((c) => c.key === code.toUpperCase());
  return entry ? entry.value : code;
}
