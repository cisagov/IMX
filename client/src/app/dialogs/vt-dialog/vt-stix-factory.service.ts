import { Injectable } from "@angular/core";
import { StixService } from "@app/stix-service.service";
import { EnvService } from "@app/env-service/env.service";
import type { StixObject } from "../../types/stix";
import { VtHashResult, VtUrlResult } from "./vt-dialog.types";
import {
  detectIpType,
  formatWhoisDate,
  getIdsResults,
  getSigmaRules,
  getUrlAnalysisStats,
  getUrlAttributes,
  getUrlHostname,
  getUrlServingIp,
  getUrlTotalEngines,
} from "./vt-dialog.utils";

/** Builds the STIX objects the VirusTotal dialog adds to the bundle. Returns objects only;
 *  tracking which indicator owns which object stays with the dialog. */
@Injectable({
  providedIn: "root",
})
export class VtStixFactoryService {
  constructor(
    private readonly stixService: StixService,
    private readonly envService: EnvService,
  ) {}

  private get createdByRef(): any {
    return this.envService.getConfigObj("default_identity", "id");
  }

  // ─── Hash search ─────────────────────────────────────────────────────────────

  private createFileObject(
    baseObject: any,
    index: number,
    name: string,
    fileIds: string[],
  ): StixObject {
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

  private createIndicators(names: string[], indicatorPattern: string, size: number): StixObject[] {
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

  private createMalwareAnalysisObject(index: number, chunk: any, fileIds: string[]): StixObject {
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

  private createMalwareObject(
    names: string[],
    kill_chain_phases: any[],
    external_references: any[],
    fileIds: string[],
  ): StixObject {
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

  private createIdsIndicatorObject(rule: any): StixObject {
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

  private createSigmaIndicatorObject(rule: any, fullYaml?: string): StixObject {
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

  /** File, indicator, malware-analysis and malware objects for one hash search. Mutates the parsed
   *  file `obj` in place (name, size, hashes, timestamps, id) so its id matches the VT data. */
  public buildHashSearchObjects(
    obj: any,
    vtHashResult: any,
    vtTtpResult: any,
  ): {
    fileIds: string[];
    newFiles: StixObject[];
    newIndicators: StixObject[];
    newMalwareAnalyses: StixObject[];
    newMalware: StixObject[];
  } {
    let names: string[] = [];
    const fileIds: string[] = [];
    let indicatorPattern = "";
    let isMalicious = false;

    const newFiles: any[] = [];
    const newIndicators: any[] = [];
    const newMalwareAnalyses: any[] = [];
    const newMalware: any[] = [];

    // Get VT Hash values
    if (vtHashResult && vtHashResult.data && vtHashResult.data.attributes) {
      const vtHashTypes = ["md5", "sha1", "sha256", "ssdeep"];
      const stixHashTypes = ["MD5", "SHA-1", "SHA-256", "SSDEEP"];
      names = vtHashResult.data.attributes.names || [];

      if (names.length >= 1) {
        obj.name = names[0];
      }

      if (vtHashResult.data.attributes.size) {
        obj.size = vtHashResult.data.attributes.size;
      }

      vtHashTypes.forEach((vtHashType, i) => {
        if (vtHashResult.data.attributes[vtHashType]) {
          const hashExists = Object.values(obj.hashes).includes(
            vtHashResult.data.attributes[vtHashType],
          );
          if (!hashExists) {
            obj.hashes[stixHashTypes[i]] = vtHashResult.data.attributes[vtHashType];
          }

          if (i > 0) {
            indicatorPattern += " OR ";
          }
          indicatorPattern += `file:hashes.'${stixHashTypes[i]}' = '${obj.hashes[stixHashTypes[i]]}'`;
        }
      });

      const date = new Date();
      obj["ctime"] = date.toISOString();
      obj["mtime"] = date.toISOString();
      obj["atime"] = date.toISOString();

      obj.id = obj.type + "--" + this.stixService.getUUIDFrIdContributingPropertiesVT(obj);

      fileIds.push(obj.id);

      if (names.length > 1) {
        names.slice(1).forEach((name, i) => {
          const newFileObj = this.createFileObject(obj, i, name, fileIds);
          newFiles.push(newFileObj);
        });

        const indicators = this.createIndicators(names, indicatorPattern, obj.size);
        newIndicators.push(...indicators);
      }

      if (vtHashResult.data.attributes.last_analysis_results) {
        const chunks = vtHashResult.data.attributes.last_analysis_results;
        Object.values(chunks).forEach((chunk: any, i) => {
          if (
            chunk &&
            chunk.category &&
            !chunk.category.includes("undetected") &&
            !chunk.category.includes("type-unsupported")
          ) {
            if (chunk.category.includes("malicious")) {
              isMalicious = true;
            }

            const malwareAnalysis = this.createMalwareAnalysisObject(i, chunk, fileIds);
            newMalwareAnalyses.push(malwareAnalysis);
          }
        });
      }
    }

    const kill_chain_phases: any[] = [];
    const external_references: any[] = [];

    if (vtTtpResult && vtTtpResult.data && isMalicious) {
      Object.keys(vtTtpResult.data).forEach((key) => {
        if (vtTtpResult.data[key] && vtTtpResult.data[key].tactics) {
          vtTtpResult.data[key].tactics.forEach((ta: any) => {
            if (ta.name) {
              const phase_object = {
                kill_chain_name: "mitre-attack",
                phase_name: ta.name.toLowerCase().replaceAll(" ", "-"),
              };

              const exists = kill_chain_phases.some(
                (phase) => JSON.stringify(phase) === JSON.stringify(phase_object),
              );
              if (!exists) {
                kill_chain_phases.push(phase_object);
              }

              if (ta.techniques && ta.techniques.length > 0) {
                ta.techniques.forEach((tq: any) => {
                  const urlResource = tq.id.split(".").join("/");

                  const newObj = {
                    external_id: tq.name,
                    source_name: "mitre_attack",
                    url: "https://attack.mitre.org/techniques/" + urlResource,
                  };

                  const exists = external_references.some(
                    (ref) => JSON.stringify(ref) === JSON.stringify(newObj),
                  );
                  if (!exists) {
                    external_references.push(newObj);
                  }
                });
              }
            }
          });
        }
      });

      if (kill_chain_phases.length > 0 || external_references.length > 0) {
        const malwareObj = this.createMalwareObject(
          names,
          kill_chain_phases,
          external_references,
          fileIds,
        );
        newMalware.push(malwareObj);
      }
    } else if (vtTtpResult && vtTtpResult.message) {
      console.info("TTP data not available:", vtTtpResult.message);
    }

    return { fileIds, newFiles, newIndicators, newMalwareAnalyses, newMalware };
  }

  // ─── IP / domain / URL observables ───────────────────────────────────────────

  public createIpObject(ip: string, type: "ipv4-addr" | "ipv6-addr"): StixObject {
    const ipObj: any = {
      type: type,
      spec_version: "2.1",
      value: ip,
    };

    ipObj.id = ipObj.type + "--" + this.stixService.getUUIDFrIdContributingPropertiesVT(ipObj);

    return ipObj;
  }

  private createAutonomousSystemObject(asn: number, asOwner?: string, rir?: string): StixObject {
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

  private createDomainObject(hostname: string, ipId: string): StixObject {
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

  public createDomainSearchObject(domain: string): StixObject {
    const domainObj: any = {
      type: "domain-name",
      spec_version: "2.1",
      value: domain,
    };
    domainObj.id =
      "domain-name--" + this.stixService.getUUIDFrIdContributingPropertiesVT(domainObj);
    return domainObj;
  }

  public createUrlSearchObject(url: string): StixObject {
    const urlObj: any = {
      type: "url",
      spec_version: "2.1",
      value: url,
    };
    urlObj.id = "url--" + this.stixService.getUUIDFrIdContributingPropertiesVT(urlObj);
    return urlObj;
  }

  // ─── Indicators ──────────────────────────────────────────────────────────────

  public createDomainSearchIndicatorObject(domain: string): StixObject {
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

  public createUrlSearchIndicatorObject(url: string): StixObject {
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

  public createIpIndicatorObject(ip: string): StixObject {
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

  public createCombinedIpDomainIndicatorObject(ip: string, domains: string[]): StixObject {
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
  public createUrlMalwareAnalysisObjects(detectionResults: any[], urlObjId: string): StixObject[] {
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

  private createObservedDataObject(
    objectRefs: string[],
    date: number,
    lastAnalysisStats?: any,
    description?: string,
    numberObserved?: number,
  ): StixObject {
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
  public createWhoisNoteObject(
    subjectValue: string,
    subjectId: string,
    rawWhois: string,
    whoisDate?: number,
  ): StixObject {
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

  public createRelationshipObject(
    sourceRef: string,
    targetRef: string,
    relationshipType = "based-on",
  ): StixObject {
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

  public createX509CertificateObject(cert: any): StixObject {
    const formatDistinguishedName = (dnObj: any): string =>
      Object.entries(dnObj || {})
        .map(([k, v]) => `${k}=${v}`)
        .join(", ");

    const formatValidityDate = (dateStr: string): string =>
      dateStr ? dateStr.replace(" ", "T").replace(/(\d{2}:\d{2}:\d{2})$/, "$1Z") : dateStr;

    const x509Obj: any = {
      type: "x509-certificate",
      spec_version: "2.1",
    };

    if (cert.thumbprint || cert.thumbprint_sha256) {
      x509Obj.hashes = {};
      if (cert.thumbprint) x509Obj.hashes["SHA-1"] = cert.thumbprint;
      if (cert.thumbprint_sha256) x509Obj.hashes["SHA-256"] = cert.thumbprint_sha256;
    }

    if (cert.version) x509Obj.version = cert.version.replace(/^V/i, "");
    if (cert.serial_number) x509Obj.serial_number = cert.serial_number;
    if (cert.issuer) x509Obj.issuer = formatDistinguishedName(cert.issuer);
    if (cert.subject) x509Obj.subject = formatDistinguishedName(cert.subject);
    if (cert.validity?.not_before)
      x509Obj.validity_not_before = formatValidityDate(cert.validity.not_before);
    if (cert.validity?.not_after)
      x509Obj.validity_not_after = formatValidityDate(cert.validity.not_after);

    if (cert.public_key?.algorithm) {
      x509Obj.subject_public_key_algorithm = cert.public_key.algorithm;
    }
    if (cert.public_key?.rsa?.modulus) {
      x509Obj.subject_public_key_modulus = cert.public_key.rsa.modulus;
    }
    if (cert.public_key?.rsa?.exponent) {
      x509Obj.subject_public_key_exponent = parseInt(cert.public_key.rsa.exponent, 16);
    }

    x509Obj.id =
      "x509-certificate--" + this.stixService.getUUIDFrIdContributingPropertiesVT(x509Obj);
    return x509Obj;
  }

  /** File SCO identified by SHA-256 alone (relation files, URL response bodies). */
  private createVtFileObject(sha256: string, name?: string, size?: number): StixObject {
    const fileObj: any = { type: "file", spec_version: "2.1", hashes: { "SHA-256": sha256 } };
    if (name) fileObj.name = name;
    if (size != null) fileObj.size = size;
    fileObj.id = "file--" + this.stixService.getUUIDFrIdContributingPropertiesVT(fileObj);
    return fileObj;
  }

  /** One indicator per IDS rule with raw text and per Sigma rule (full YAML when fetched). */
  public createRuleIndicators(
    result: VtHashResult | undefined,
    sigmaFullRules: Map<string, string>,
  ): StixObject[] {
    const indicators: StixObject[] = [];

    for (const rule of getIdsResults(result)) {
      if (rule.rule_raw) {
        indicators.push(this.createIdsIndicatorObject(rule));
      }
    }

    for (const rule of getSigmaRules(result)) {
      indicators.push(this.createSigmaIndicatorObject(rule, sigmaFullRules.get(rule.rule_id)));
    }

    return indicators;
  }

  // ─── VT relation conversion ──────────────────────────────────────────────────
  // Each builder takes the relation data plus the indicator's `converted` set (values already
  // turned into STIX, updated here) and returns only the new objects, in the order to add them.

  /** A domain-name and an observed-data per newly seen pDNS hostname of an IP. */
  public buildIpResolutionObjects(
    ipObj: StixObject,
    resolutions: any[],
    converted: Set<string>,
  ): { domainObj: StixObject; observedObj: StixObject }[] {
    const out: { domainObj: StixObject; observedObj: StixObject }[] = [];

    for (const resolution of resolutions) {
      const hostname = resolution.attributes?.host_name;
      if (!hostname || converted.has(hostname)) continue;

      const lastAnalysisStats =
        resolution.attributes?.last_analysis_stats ??
        resolution.attributes?.host_name_last_analysis_stats;
      const domainObj = this.createDomainObject(hostname, ipObj.id);
      const observedObj = this.createObservedDataObject(
        [ipObj.id, domainObj.id],
        resolution.attributes.date,
        lastAnalysisStats,
      );
      out.push({ domainObj, observedObj });
      converted.add(hostname);
    }

    return out;
  }

  /** New IP SCOs for a domain's pDNS resolutions. Mutates `domainObj.resolves_to_refs` to
   *  include both new IPs and IPs already in `existing`. */
  public buildDomainResolutionObjects(
    domainObj: any,
    resolutions: any[],
    existing: StixObject[],
    converted: Set<string>,
  ): StixObject[] {
    const out: StixObject[] = [];
    const newIpIds: string[] = [];

    for (const resolution of resolutions) {
      const ip = resolution.attributes?.ip_address;
      if (!ip || converted.has(ip)) continue;

      const existingIp = existing.find(
        (o) => (o.type === "ipv4-addr" || o.type === "ipv6-addr") && o.value === ip,
      );
      if (existingIp) {
        if (!newIpIds.includes(existingIp.id)) newIpIds.push(existingIp.id);
        converted.add(ip);
        continue;
      }

      const ipObj = this.createIpObject(ip, detectIpType(ip));
      out.push(ipObj);
      newIpIds.push(ipObj.id);
      converted.add(ip);
    }

    if (newIpIds.length) {
      const refs: string[] = domainObj.resolves_to_refs || [];
      domainObj.resolves_to_refs = Array.from(new Set([...refs, ...newIpIds]));
    }

    return out;
  }

  /** File SCOs (reusing files already in `existing`) plus a `communicates-with`
   *  relationship from each file to the domain. */
  public buildDomainCommunicatingFileObjects(
    domainObj: StixObject,
    files: any[],
    existing: StixObject[],
    converted: Set<string>,
  ): StixObject[] {
    const out: StixObject[] = [];

    for (const file of files) {
      const sha256 = file.attributes?.sha256;
      if (!sha256 || converted.has(sha256)) continue;

      let fileObj = existing.find((o) => o.type === "file" && o.hashes?.["SHA-256"] === sha256);
      if (!fileObj) {
        fileObj = this.createVtFileObject(
          sha256,
          file.attributes?.names?.[0],
          file.attributes?.size,
        );
        out.push(fileObj);
      }
      out.push(this.createRelationshipObject(fileObj.id, domainObj.id, "communicates-with"));

      converted.add(sha256);
    }

    return out;
  }

  /** Builds STIX objects from a URL's serving-IP relation and response attributes:
   *  the serving ipv4/6-addr, its autonomous-system, the resolved domain-name, the HTTPS
   *  x509-certificate, the response-body file, and an observed-data grouping them with the URL.
   *  SCOs are deduped against `existing` so an address reached by multiple paths appears once;
   *  existing IP / domain SCOs get their `belongs_to_refs` / `resolves_to_refs` extended in place. */
  public buildUrlServingIpObjects(
    urlObj: StixObject,
    result: VtUrlResult | undefined,
    existing: any[],
    converted: Set<string>,
  ): StixObject[] {
    const url = urlObj.value;
    const ip = getUrlServingIp(result);
    // Re-entrancy guard: only process a given serving IP once per URL.
    if (!ip || converted.has(ip)) return [];
    converted.add(ip);

    const out: any[] = [];
    const attrs = getUrlAttributes(result) ?? {};
    const ipAttrs = result?.relations?.servingIp?.data?.data?.attributes ?? {};

    const objectRefs: string[] = [urlObj.id];

    // --- Autonomous System (created first so the IP can reference it) ---
    let asObj: any = null;
    if (ipAttrs.asn != null) {
      asObj = existing.find((o) => o.type === "autonomous-system" && o.number === ipAttrs.asn);
      if (!asObj) {
        asObj = this.createAutonomousSystemObject(
          ipAttrs.asn,
          ipAttrs.as_owner,
          ipAttrs.regional_internet_registry,
        );
        out.push(asObj);
      }
    }

    // --- Serving IP (deduped: may already exist from an IP search, a domain resolution, or the URL host literal) ---
    let ipObj = existing.find(
      (o) => (o.type === "ipv4-addr" || o.type === "ipv6-addr") && o.value === ip,
    );
    if (!ipObj) {
      ipObj = this.createIpObject(ip, detectIpType(ip));
      if (asObj) ipObj.belongs_to_refs = [asObj.id];
      out.push(ipObj);
    } else if (asObj && !ipObj.belongs_to_refs?.includes(asObj.id)) {
      ipObj.belongs_to_refs = Array.from(new Set([...(ipObj.belongs_to_refs || []), asObj.id]));
    }
    objectRefs.push(ipObj.id);

    // --- Resolved domain (only when the URL host is a hostname, not an IP literal) ---
    const hostname = getUrlHostname(result);
    const hostIsDomain =
      !!hostname &&
      /[a-zA-Z]/.test(hostname) &&
      !hostname.includes(":") &&
      !hostname.startsWith("[");
    if (hostIsDomain) {
      let domainObj = existing.find((o) => o.type === "domain-name" && o.value === hostname);
      if (!domainObj) {
        domainObj = this.createDomainObject(hostname, ipObj.id);
        out.push(domainObj);
      } else {
        domainObj.resolves_to_refs = Array.from(
          new Set([...(domainObj.resolves_to_refs || []), ipObj.id]),
        );
      }
      objectRefs.push(domainObj.id);
    }

    // --- HTTPS certificate (lives on the serving-IP object; absent for plain-HTTP URLs) ---
    const cert = ipAttrs.last_https_certificate;
    if (cert) {
      const x509Obj = this.createX509CertificateObject(cert);
      if (!existing.some((o) => o.id === x509Obj.id)) out.push(x509Obj);
      objectRefs.push(x509Obj.id);
    }

    // --- Response body file ---
    const bodySha256 = attrs.last_http_response_content_sha256;
    if (bodySha256) {
      let fileObj = existing.find((o) => o.type === "file" && o.hashes?.["SHA-256"] === bodySha256);
      if (!fileObj) {
        fileObj = this.createVtFileObject(
          bodySha256,
          undefined,
          attrs.last_http_response_content_length,
        );
        out.push(fileObj);
      }
      objectRefs.push(fileObj.id);
    }

    // --- Observed-data grouping (carries the VT detection/serving-IP summary) ---
    const observedDate = attrs.last_analysis_date || attrs.last_submission_date;
    const observedObj = this.createObservedDataObject(
      objectRefs,
      observedDate,
      undefined,
      this.buildUrlObservedDescription(result, ip, ipAttrs),
      attrs.times_submitted,
    );
    out.push(observedObj);

    // --- Indicator --based-on--> observed-data ---
    const indicatorObj = existing.find(
      (o) => o.type === "indicator" && o.pattern === `[url:value = '${url}']`,
    );
    if (indicatorObj) {
      out.push(this.createRelationshipObject(indicatorObj.id, observedObj.id, "based-on"));
    }

    return out;
  }

  private buildUrlObservedDescription(
    result: VtUrlResult | undefined,
    ip: string,
    ipAttrs: any,
  ): string {
    const stats = getUrlAnalysisStats(result);
    const total = getUrlTotalEngines(result);
    const attrs = getUrlAttributes(result) ?? {};
    const headers = attrs.last_http_response_headers ?? {};
    const contentType = headers["content-type"] || headers["Content-Type"] || "unknown";
    const code = attrs.last_http_response_code ?? "N/A";
    const length = attrs.last_http_response_content_length ?? "unknown";

    let desc = `VirusTotal URL analysis. ${stats.malicious} malicious, ${stats.suspicious} suspicious out of ${total} engines.`;
    desc += ` HTTP ${code}, content-type ${contentType}, ${length} bytes.`;

    const asParts: string[] = [];
    if (ipAttrs.asn != null) asParts.push(`AS${ipAttrs.asn}`);
    if (ipAttrs.as_owner) asParts.push(ipAttrs.as_owner);
    if (ipAttrs.country) asParts.push(ipAttrs.country);
    desc += asParts.length ? ` Served by ${ip} (${asParts.join(" ")}).` : ` Served by ${ip}.`;

    const ipStats = ipAttrs.last_analysis_stats;
    if (ipStats && (ipStats.malicious || ipStats.suspicious)) {
      desc += ` Serving IP scored ${ipStats.malicious ?? 0} malicious, ${ipStats.suspicious ?? 0} suspicious.`;
    }

    if (Array.isArray(attrs.threat_names) && attrs.threat_names.length) {
      desc += ` Threat names: ${attrs.threat_names.join(", ")}.`;
    }
    return desc;
  }
}
