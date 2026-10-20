import { Injectable } from "@angular/core";
import { StixService } from "@app/stix-service.service";
import { EnvService } from "@app/env-service/env.service";
import { detectIpType, formatWhoisDate } from "./vt-dialog.utils";

/** Builds the STIX objects the VirusTotal dialog adds to the bundle. Returns objects only;
 *  tracking which indicator owns which object stays with the dialog. */
@Injectable({
  providedIn: "root",
})
export class VtStixFactoryService {
  constructor(
    private stixService: StixService,
    private envService: EnvService,
  ) {}

  private get createdByRef(): any {
    return this.envService.getConfigObj("default_identity", "id");
  }

  // ─── Hash search ─────────────────────────────────────────────────────────────

  createFileObject(baseObject: any, index: number, name: string, fileIds: string[]): any {
    const date = new Date();
    const millSec = date.getMilliseconds();
    date.setMilliseconds(millSec + index * 10);

    const fileObject: any = {
      type: "file",
      spec_version: "2.1",
      name: name,
      hashes: { ...baseObject.hashes },
      ctime: date.toISOString(),
      mtime: date.toISOString(),
      atime: date.toISOString(),
    };

    if (baseObject.size) {
      fileObject.size = baseObject.size;
    }

    fileObject.id =
      fileObject.type + "--" + this.stixService.getUUIDFrIdContributingPropertiesVT(fileObject);
    fileIds.push(fileObject.id);

    return fileObject;
  }

  createIndicators(names: string[], indicatorPattern: string, size: number): any[] {
    const indicators: any[] = [];

    let indicatorPatternCombined = "(" + indicatorPattern + ")";
    let indicatorPatternName = "";

    for (const name of names) {
      if (indicatorPatternName) {
        indicatorPatternName += " OR ";
      }

      let patternName = name;
      if (name.includes("'")) {
        patternName = name.replace(/'/g, "\\'");
      }

      indicatorPatternName += `file:name = '${patternName}'`;
    }

    if (indicatorPatternName) {
      indicatorPatternCombined += ` AND (${indicatorPatternName})`;
    }
    if (size) {
      indicatorPatternCombined += ` AND (file:size = ${size})`;
    }

    const date = new Date();

    const indicator: any = {
      type: "indicator",
      spec_version: "2.1",
      created: date.toISOString(),
      modified: date.toISOString(),
      valid_from: date.toISOString(),
      indicator_types: ["malicious-activity"],
      pattern_type: "stix",
      pattern_version: "2.1",
      pattern: "[ " + indicatorPatternCombined + " ]",
    };

    if (names[0]) {
      indicator.name = names[0];
    }

    indicator.id =
      indicator.type + "--" + this.stixService.getUUIDFrIdContributingPropertiesVT(indicator);

    indicators.push(indicator);
    return indicators;
  }

  createMalwareAnalysisObject(index: number, chunk: any, fileIds: string[]): any {
    const date = new Date();
    const millSec = date.getMilliseconds();
    date.setMilliseconds(millSec + index * 10);

    const malwareAnalysis: any = {
      type: "malware-analysis",
      spec_version: "2.1",
      created: date.toISOString(),
      modified: date.toISOString(),
    };

    if (chunk.engine_name) {
      malwareAnalysis.product = chunk.engine_name.toLowerCase();
    }

    if (chunk.result) {
      malwareAnalysis.result_name = chunk.result;
    }

    if (fileIds && fileIds.length > 0) {
      malwareAnalysis.analysis_sco_refs = [...fileIds];
    }

    malwareAnalysis.id =
      malwareAnalysis.type +
      "--" +
      this.stixService.getUUIDFrIdContributingProperties(malwareAnalysis);

    return malwareAnalysis;
  }

  createMalwareObject(
    names: string[],
    kill_chain_phases: any[],
    external_references: any[],
    fileIds: string[],
  ): any {
    const date = new Date();
    const millSec = date.getMilliseconds();
    date.setMilliseconds(millSec + 1 * 10);

    const malwareObject: any = {
      type: "malware",
      spec_version: "2.1",
      created: date.toISOString(),
      modified: date.toISOString(),
      is_family: false,
    };

    const name = names.length >= 1 ? names[0] : "";

    if (name) {
      malwareObject.name = name;
    }

    if (fileIds.length > 0) {
      malwareObject.sample_refs = [...fileIds];
    }

    if (kill_chain_phases && kill_chain_phases.length > 0) {
      malwareObject.kill_chain_phases = kill_chain_phases;
    }

    if (external_references && external_references.length > 0) {
      malwareObject.external_references = external_references;
    }

    malwareObject.id =
      malwareObject.type + "--" + this.stixService.getUUIDFrIdContributingProperties(malwareObject);

    return malwareObject;
  }

  createIdsIndicatorObject(rule: any): any {
    const now = new Date().toISOString();
    const indicator: any = {
      type: "indicator",
      spec_version: "2.1",
      created_by_ref: this.createdByRef,
      created: now,
      modified: now,
      name: rule.rule_msg || `IDS Rule ${rule.rule_id}`,
      description: `Source: ${rule.rule_source || "Unknown"}. Category: ${rule.rule_category || "Unknown"}. Severity: ${rule.alert_severity || "Unknown"}.`,
      indicator_types: ["malicious-activity"],
      pattern: rule.rule_raw.trim(),
      pattern_type: "snort",
      valid_from: now,
    };
    indicator.id = "indicator--" + this.stixService.getUUIDFrIdContributingPropertiesVT(indicator);
    return indicator;
  }

  createSigmaIndicatorObject(rule: any, fullYaml?: string): any {
    const now = new Date().toISOString();
    const indicator: any = {
      type: "indicator",
      spec_version: "2.1",
      created_by_ref: this.createdByRef,
      created: now,
      modified: now,
      name: rule.rule_title || `Sigma Rule ${rule.rule_id}`,
      description: `Author: ${rule.rule_author || "Unknown"}. Source: ${rule.rule_source || "Unknown"}. Level: ${rule.rule_level || "Unknown"}.`,
      indicator_types: ["malicious-activity"],
      pattern: (fullYaml || rule.rule_title).trim(),
      pattern_type: "sigma",
      valid_from: now,
    };
    indicator.id = "indicator--" + this.stixService.getUUIDFrIdContributingPropertiesVT(indicator);
    return indicator;
  }

  // ─── IP / domain / URL observables ───────────────────────────────────────────

  createIpObject(ip: string, type: "ipv4-addr" | "ipv6-addr"): any {
    const ipObj: any = {
      type: type,
      spec_version: "2.1",
      value: ip,
    };

    ipObj.id = ipObj.type + "--" + this.stixService.getUUIDFrIdContributingPropertiesVT(ipObj);

    return ipObj;
  }

  createAutonomousSystemObject(asn: number, asOwner?: string, rir?: string): any {
    const asObj: any = {
      type: "autonomous-system",
      spec_version: "2.1",
      number: asn,
    };
    if (asOwner) asObj.name = asOwner;
    if (rir) asObj.rir = rir;
    asObj.id = "autonomous-system--" + this.stixService.getUUIDFrIdContributingPropertiesVT(asObj);
    return asObj;
  }

  createDomainObject(hostname: string, ipId: string): any {
    const domainObj: any = {
      type: "domain-name",
      spec_version: "2.1",
      value: hostname,
      resolves_to_refs: [ipId],
    };
    domainObj.id =
      "domain-name--" + this.stixService.getUUIDFrIdContributingPropertiesVT(domainObj);
    return domainObj;
  }

  createDomainSearchObject(domain: string): any {
    const domainObj: any = {
      type: "domain-name",
      spec_version: "2.1",
      value: domain,
    };
    domainObj.id =
      "domain-name--" + this.stixService.getUUIDFrIdContributingPropertiesVT(domainObj);
    return domainObj;
  }

  createUrlSearchObject(url: string): any {
    const urlObj: any = {
      type: "url",
      spec_version: "2.1",
      value: url,
    };
    urlObj.id = "url--" + this.stixService.getUUIDFrIdContributingPropertiesVT(urlObj);
    return urlObj;
  }

  // ─── Indicators ──────────────────────────────────────────────────────────────

  createDomainSearchIndicatorObject(domain: string): any {
    const now = new Date().toISOString();
    const indicator: any = {
      type: "indicator",
      spec_version: "2.1",
      created_by_ref: this.createdByRef,
      created: now,
      modified: now,
      name: `Malicious Domain - ${domain}`,
      indicator_types: ["malicious-activity"],
      pattern: `[domain-name:value = '${domain}']`,
      pattern_type: "stix",
      pattern_version: "2.1",
      valid_from: now,
    };
    indicator.id = "indicator--" + this.stixService.getUUIDFrIdContributingPropertiesVT(indicator);
    return indicator;
  }

  createUrlSearchIndicatorObject(url: string): any {
    const now = new Date().toISOString();
    const indicator: any = {
      type: "indicator",
      spec_version: "2.1",
      created_by_ref: this.createdByRef,
      created: now,
      modified: now,
      name: `Malicious URL - ${url}`,
      indicator_types: ["malicious-activity"],
      pattern: `[url:value = '${url}']`,
      pattern_type: "stix",
      pattern_version: "2.1",
      valid_from: now,
    };
    indicator.id = "indicator--" + this.stixService.getUUIDFrIdContributingPropertiesVT(indicator);
    return indicator;
  }

  createIpIndicatorObject(ip: string): any {
    const now = new Date().toISOString();
    const ipType = detectIpType(ip);
    const scoType = ipType === "ipv6-addr" ? "ipv6-addr" : "ipv4-addr";
    const indicator: any = {
      type: "indicator",
      spec_version: "2.1",
      created_by_ref: this.createdByRef,
      created: now,
      modified: now,
      name: `Malicious IP - ${ip}`,
      indicator_types: ["malicious-activity"],
      pattern: `[${scoType}:value = '${ip}']`,
      pattern_type: "stix",
      pattern_version: "2.1",
      valid_from: now,
    };
    indicator.id = "indicator--" + this.stixService.getUUIDFrIdContributingPropertiesVT(indicator);
    return indicator;
  }

  createCombinedIpDomainIndicatorObject(ip: string, domains: string[]): any {
    const now = new Date().toISOString();
    const pattern = domains
      .map(
        (domain) =>
          `[domain-name:value = '${domain}' AND domain-name.resolves_to_refs[*].value = '${ip}']`,
      )
      .join(" OR ");

    const indicator: any = {
      type: "indicator",
      spec_version: "2.1",
      created_by_ref: this.createdByRef,
      created: now,
      modified: now,
      name: `pDNS Resolutions - ${ip}`,
      description: `Passive DNS resolutions observed for IP ${ip}.`,
      indicator_types: ["malicious-activity"],
      pattern,
      pattern_type: "stix",
      pattern_version: "2.1",
      valid_from: now,
    };
    indicator.id = "indicator--" + this.stixService.getUUIDFrIdContributingPropertiesVT(indicator);
    return indicator;
  }

  // ─── Analysis, notes and relationships ───────────────────────────────────────

  /** Builds one malware-analysis SDO per URL engine that reported malicious or suspicious,
   *  each referencing the URL SCO. Harmless/undetected/type-unsupported engines are skipped. */
  createUrlMalwareAnalysisObjects(detectionResults: any[], urlObjId: string): any[] {
    const detections = detectionResults.filter(
      (d) => d.category === "malicious" || d.category === "suspicious",
    );

    return detections.map((chunk, index) => {
      const date = new Date();
      date.setMilliseconds(date.getMilliseconds() + index * 10);

      const malwareAnalysis: any = {
        type: "malware-analysis",
        spec_version: "2.1",
        created: date.toISOString(),
        modified: date.toISOString(),
      };

      if (chunk.engine_name) malwareAnalysis.product = chunk.engine_name.toLowerCase();
      if (chunk.category) malwareAnalysis.result = chunk.category;
      if (chunk.result) malwareAnalysis.result_name = chunk.result;
      malwareAnalysis.analysis_sco_refs = [urlObjId];

      malwareAnalysis.id =
        malwareAnalysis.type +
        "--" +
        this.stixService.getUUIDFrIdContributingProperties(malwareAnalysis);
      return malwareAnalysis;
    });
  }

  createObservedDataObject(
    objectRefs: string[],
    date: number,
    lastAnalysisStats?: any,
    description?: string,
    numberObserved?: number,
  ): any {
    const now = new Date().toISOString();
    const observed = date ? new Date(date * 1000).toISOString() : now;
    const obj: any = {
      type: "observed-data",
      spec_version: "2.1",
      id:
        "observed-data--" +
        this.stixService.getUUIDFrIdContributingPropertiesVT({ type: "observed-data" }),
      created_by_ref: this.createdByRef,
      created: now,
      modified: now,
      first_observed: observed,
      last_observed: observed,
      number_observed: numberObserved && numberObserved > 0 ? numberObserved : 1,
      object_refs: [...objectRefs],
    };
    if (description) {
      obj.description = description;
    } else if (lastAnalysisStats) {
      const malicious = lastAnalysisStats.malicious ?? 0;
      const suspicious = lastAnalysisStats.suspicious ?? 0;
      const total = Object.values(lastAnalysisStats).reduce(
        (sum: number, v: any) => sum + (v ?? 0),
        0,
      );
      obj.description = `VirusTotal passive DNS resolution. Domain threat score: ${malicious} malicious, ${suspicious} suspicious out of ${total} engines.`;
    }
    return obj;
  }

  // STIX 2.1 has no WHOIS object, so the raw registration blob is carried verbatim on a note
  // referencing the domain-name / ip SCO the search already created.
  createWhoisNoteObject(
    subjectValue: string,
    subjectId: string,
    rawWhois: string,
    whoisDate?: number,
  ): any {
    const now = new Date().toISOString();
    const note: any = {
      type: "note",
      spec_version: "2.1",
      created_by_ref: this.createdByRef,
      created: now,
      modified: now,
      abstract: `WHOIS record for ${subjectValue}${whoisDate ? ` (${formatWhoisDate(whoisDate)})` : ""}`,
      content: rawWhois.trim(),
      object_refs: [subjectId],
    };
    note.id = "note--" + this.stixService.getUUIDFrIdContributingPropertiesVT(note);
    return note;
  }

  createRelationshipObject(
    sourceRef: string,
    targetRef: string,
    relationshipType = "based-on",
  ): any {
    const now = new Date().toISOString();
    const rel: any = {
      type: "relationship",
      spec_version: "2.1",
      created_by_ref: this.createdByRef,
      created: now,
      modified: now,
      relationship_type: relationshipType,
      source_ref: sourceRef,
      target_ref: targetRef,
    };
    rel.id = "relationship--" + this.stixService.getUUIDFrIdContributingPropertiesVT(rel);
    return rel;
  }
}
