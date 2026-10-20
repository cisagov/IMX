import { COUNTRIES } from "@app/models/countries";
import type { IndicatorType } from "./vt-dialog.types";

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
