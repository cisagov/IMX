//EXTENSION DEFINITIONS
import extension_schemas from "../../schemas/common/extension-definitions/extension-definitions.json";

//PREDEFINED
import hmlStatement from "../../schemas/common/extension-definitions/predefined/hml-statement.json";
import stix1xArchiveFile from "../../schemas/common/extension-definitions/predefined/stix1x-archive-file.json";
import stix1xAttackPattern from "../../schemas/common/extension-definitions/predefined/stix1x-attack-pattern.json";
import stix1xCampaign from "../../schemas/common/extension-definitions/predefined/stix1x-campaign.json";
import stix1xCoa from "../../schemas/common/extension-definitions/predefined/stix1x-coa.json";
import stix1xEmailMessage from "../../schemas/common/extension-definitions/predefined/stix1x-email-message.json";
import stix1xIcmpHeader from "../../schemas/common/extension-definitions/predefined/stix1x-icmp-header.json";
import stix1xIncident from "../../schemas/common/extension-definitions/predefined/stix1x-incident.json";
import stix1xIndicator from "../../schemas/common/extension-definitions/predefined/stix1x-indicator.json";
import stix1xMalware from "../../schemas/common/extension-definitions/predefined/stix1x-malware.json";
import stix1xNetworkSocket from "../../schemas/common/extension-definitions/predefined/stix1x-network-socket.json";
import stix1xVictimTarget from "../../schemas/common/extension-definitions/predefined/stix1x-victim-target.json";
import stix1xVulnerability from "../../schemas/common/extension-definitions/predefined/stix1x-vulnerability.json";

//COMMON
import binary from "../../schemas/common/binary.json";
import bundle from "../../schemas/common/bundle.json";
import core from "../../schemas/common/core.json";
import coc from "../../schemas/common/cyber-observable-core.json";
import dictionary from "../../schemas/common/dictionary.json";
import extDef from "../../schemas/common/extension-definition.json";
import extension from "../../schemas/common/extension.json";
import externalRef from "../../schemas/common/external-reference.json";
import granularMarking from "../../schemas/common/granular-marking.json";
import hashesType from "../../schemas/common/hashes-type.json";
import hex from "../../schemas/common/hex.json";
import identifier from "../../schemas/common/identifier.json";
import intendedEffectStatement from "../../schemas/common/intended-effect-statement.json";
import killChainPhase from "../../schemas/common/kill-chain-phase.json";
import languageContent from "../../schemas/common/language-content.json";
import malwareBehavior from "../../schemas/common/malware-behavior.json";
import malwareExtension from "../../schemas/common/malware-extension.json";
import malwareMethod from "../../schemas/common/malware-method.json";
import malwareObjective from "../../schemas/common/malware-objective.json";
import markingDefinition from "../../schemas/common/marking-definition.json";
import objectDefinition from "../../schemas/common/object-definition.json";
import properties from "../../schemas/common/properties.json";
import timestamp from "../../schemas/common/timestamp.json";
import urlRegex from "../../schemas/common/url-regex.json";
import acs from "../../schemas/common/isa-acs-3-0.json";

//OBSERVABLE
import artifact from "../../schemas/observables/artifact.json";
import autonomousSystem from "../../schemas/observables/autonomous-system.json";
import directory from "../../schemas/observables/directory.json";
import domainName from "../../schemas/observables/domain-name.json";
import emailAddr from "../../schemas/observables/email-addr.json";
import emailMessage from "../../schemas/observables/email-message.json";
import file from "../../schemas/observables/file.json";
import ipv4Addr from "../../schemas/observables/ipv4-addr.json";
import ipv6Addr from "../../schemas/observables/ipv6-addr.json";
import macAddr from "../../schemas/observables/mac-addr.json";
import mutex from "../../schemas/observables/mutex.json";
import networkTraffic from "../../schemas/observables/network-traffic.json";
import process from "../../schemas/observables/process.json";
import software from "../../schemas/observables/software.json";
import url from "../../schemas/observables/url.json";
import userAccount from "../../schemas/observables/user-account.json";
import windowsRegistryKey from "../../schemas/observables/windows-registry-key.json";
import x509Certificate from "../../schemas/observables/x509-certificate.json";

//SDO
import attackPattern from "../../schemas/sdos/attack-pattern.json";
import campaign from "../../schemas/sdos/campaign.json";
import courseOfAction from "../../schemas/sdos/course-of-action.json";
import grouping from "../../schemas/sdos/grouping.json";
import identity from "../../schemas/sdos/identity.json";
import incident from "../../schemas/sdos/incident.json";
import indicator from "../../schemas/sdos/indicator.json";
import infrastructure from "../../schemas/sdos/infrastructure.json";
import intrusionSet from "../../schemas/sdos/intrusion-set.json";
import location from "../../schemas/sdos/location.json";
import malwareAnalysis from "../../schemas/sdos/malware-analysis.json";
import malware from "../../schemas/sdos/malware.json";
import note from "../../schemas/sdos/note.json";
import observedData from "../../schemas/sdos/observed-data.json";
import opinion from "../../schemas/sdos/opinion.json";
import report from "../../schemas/sdos/report.json";
import threatActor from "../../schemas/sdos/threat-actor.json";
import tool from "../../schemas/sdos/tool.json";
import vulnerability from "../../schemas/sdos/vulnerability.json";

//SRO
import relationship from "../../schemas/sros/relationship.json";
import sighting from "../../schemas/sros/sighting.json";

import { Schema, Validator, ValidationError } from "jsonschema";
import type { StixObject } from "../../types/stix";

interface ValidationReport {
  errors: ValidationError[];
}
const extensionSchemas = extension_schemas as Record<string, Schema>;

/**
 * Validates STIX object against appropriate schemas
 * @param object STIX 2.1 Object to be validated against schema
 * @returns Array of errors. If properly structured STIX object with no validation error, errors array will be empty.
 */
export function validateStix(object: StixObject) {
  let reportResult: ValidationReport = { errors: [] };

  const v = new Validator();
  initializeValidator(v);

  const objectTypes: Record<string, Schema> = {
    artifact: artifact,
    "autonomous-system": autonomousSystem,
    directory: directory,
    "domain-name": domainName,
    "email-addr": emailAddr,
    "email-message": schemaDefinition(emailMessage),
    file: file,
    "ipv4-addr": ipv4Addr,
    "ipv6-addr": ipv6Addr,
    "mac-addr": macAddr,
    mutex: mutex,
    "network-traffic": networkTraffic,
    process: process,
    software: software,
    url: url,
    "user-account": userAccount,
    "windows-registry-key": windowsRegistryKey,
    "x509-certificate": x509Certificate,
    "attack-pattern": attackPattern,
    campaign: campaign,
    "course-of-action": courseOfAction,
    grouping: grouping,
    identity: identity,
    incident: incident,
    indicator: indicator,
    infrastructure: infrastructure,
    "intrusion-set": intrusionSet,
    location: location,
    "malware-analysis": malwareAnalysis,
    malware: malware,
    note: note,
    "observed-data": observedData,
    opinion: opinion,
    report: report,
    "threat-actor": threatActor,
    tool: tool,
    vulnerability: vulnerability,
    relationship: relationship,
    sighting: sighting,
  };

  if (objectTypes[object.type]) {
    validate(object, objectTypes[object.type], reportResult, v);
  }

  const extensionResult = validateExtension(object, v);

  if (extensionResult.errors) {
    reportResult.errors = [...reportResult.errors, ...extensionResult.errors];
  }

  return reportResult;
}

/**
 * Validates STIX Object against extension-definition specific schemas.
 * @param object STIX 2.1 Object to be validated against schema
 * @returns Array of errors. If properly structured STIX object with no validation error, errors array will be empty.
 */
export function validateExtension(object: StixObject, v: Validator | null = null) {
  let report: ValidationReport = { errors: [] };

  if (v == null) {
    v = new Validator();

    initializeValidator(v);
  }

  if (object.extensions) {
    for (const extId in object.extensions) {
      if (extensionSchemas[extId]) validate(object, extensionSchemas[extId], report, v);
    }
  }

  return report;
}

/**
 * Helper function to validate STIX Object to specific schema, and cocatenates the errors to previous report object in-place.
 * @param object STIX 2.1 Object to be validated against schema
 * @param schema Schema to validate
 * @param report the Report object to be modified in-place
 */
function validate(object: StixObject, schema: Schema, report: ValidationReport, v: Validator) {
  const validateResult = v.validate(object, schema);

  if (validateResult.errors) {
    report.errors = [...report.errors, ...validateResult.errors];
  }
}

/**
 * Add default STIX object schemas to the validator object.
 * @param v Validator class to add Schemas to
 */
function initializeValidator(v: Validator) {
  //EXTENSIONS
  for (const key in extensionSchemas) {
    const schema = extensionSchemas[key];

    v.addSchema(schema, schema["$id"]);
  }

  //PREDEFINED
  addSchema(v, hmlStatement);
  addSchema(v, stix1xArchiveFile);
  addSchema(v, stix1xAttackPattern);
  addSchema(v, stix1xCampaign);
  addSchema(v, stix1xCoa);
  addSchema(v, stix1xEmailMessage);
  addSchema(v, stix1xIcmpHeader);
  addSchema(v, stix1xIncident);
  addSchema(v, stix1xIndicator);
  addSchema(v, stix1xMalware);
  addSchema(v, stix1xNetworkSocket);
  addSchema(v, stix1xVictimTarget);
  addSchema(v, stix1xVulnerability);

  //COMMON
  addSchema(v, binary);
  addSchema(v, bundle);
  addSchema(v, core);
  addSchema(v, coc);
  addSchema(v, dictionary);
  addSchema(v, extDef);
  addSchema(v, extension);
  addSchema(v, externalRef);
  addSchema(v, granularMarking);
  addSchema(v, hashesType);
  addSchema(v, hex);
  addSchema(v, schemaDefinition(identifier));
  addSchema(v, intendedEffectStatement);
  addSchema(v, killChainPhase);
  addSchema(v, languageContent);
  addSchema(v, malwareBehavior);
  addSchema(v, malwareExtension);
  addSchema(v, malwareMethod);
  addSchema(v, malwareObjective);
  addSchema(v, schemaDefinition(markingDefinition));
  addSchema(v, schemaDefinition(objectDefinition));
  addSchema(v, properties);
  addSchema(v, timestamp);
  addSchema(v, urlRegex);
  addSchema(v, acs);

  //OBSERVABLES
  addSchema(v, artifact);
  addSchema(v, autonomousSystem);
  addSchema(v, directory);
  addSchema(v, domainName);
  addSchema(v, emailAddr);
  addSchema(v, schemaDefinition(emailMessage));
  addSchema(v, file);
  addSchema(v, ipv4Addr);
  addSchema(v, ipv6Addr);
  addSchema(v, macAddr);
  addSchema(v, mutex);
  addSchema(v, networkTraffic);
  addSchema(v, process);
  addSchema(v, software);
  addSchema(v, url);
  addSchema(v, userAccount);
  addSchema(v, windowsRegistryKey);
  addSchema(v, x509Certificate);

  //SDOS
  addSchema(v, attackPattern);
  addSchema(v, campaign);
  addSchema(v, courseOfAction);
  addSchema(v, grouping);
  addSchema(v, identity);
  addSchema(v, incident);
  addSchema(v, indicator);
  addSchema(v, infrastructure);
  addSchema(v, intrusionSet);
  addSchema(v, location);
  addSchema(v, malwareAnalysis);
  addSchema(v, malware);
  addSchema(v, note);
  addSchema(v, observedData);
  addSchema(v, opinion);
  addSchema(v, report);
  addSchema(v, threatActor);
  addSchema(v, tool);
  addSchema(v, vulnerability);

  //SROS
  addSchema(v, relationship);
  addSchema(v, sighting);
}

function addSchema(v: Validator, schema: Schema) {
  v.addSchema(schema, schema["$id"]);
}

// JSON imports infer absent members of union branches as optional undefined.
// The JSON data itself cannot contain undefined; adapt those static schema files
// at this boundary to jsonschema's older Schema declaration.
function schemaDefinition(schema: object): Schema {
  return schema as Schema;
}
