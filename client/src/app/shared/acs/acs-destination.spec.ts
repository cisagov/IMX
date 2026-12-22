import { beforeEach, describe, expect, it } from "vitest";
import {
  determineAcsDestination,
  storeAcsDestination,
  tlpForDestination,
  tlpMarkingIdForDestination,
} from "./acs-destination";
import { TLP20_OPTIONS } from "../../tlpMarkingDef";
import type { AcsExtension } from "../../types/stix";

const CYBER_THREAT = "INFORMATION-DIRECTLY-RELATED-TO-CYBERSECURITY-THREAT";
const NONFED = [{ rule_effect: "permit", sharing_scope: ["NONFED"] }];

function extension(
  formal: string[],
  shareability: string[],
  furtherSharing: AcsExtension["further_sharing"] = [],
): AcsExtension {
  return {
    policy_reference: "",
    control_set: { formal_determination: formal, shareability },
    further_sharing: furtherSharing,
  };
}

beforeEach(() => localStorage.clear());

describe("determineAcsDestination", () => {
  it.each([
    [[CYBER_THREAT, "PUBREL"], [], [], "Permit", "Permit", "Federal, Public (TLP:CLEAR)"],
    [[CYBER_THREAT], ["AIS"], [], "Deny", "Permit", "Federal, Public (TLP:GREEN)"],
    [[CYBER_THREAT], ["AIS"], NONFED, "Deny", "Deny", "Federal, Public (TLP:AMBER)"],
    [[CYBER_THREAT], ["CISCP"], [], "Deny", "Permit", "Federal, CISCP (TLP:GREEN)"],
    [[CYBER_THREAT], ["CISCP"], NONFED, "Deny", "Deny", "Federal, CISCP (TLP:AMBER)"],
    [[CYBER_THREAT], ["CISCP", "AIS"], [], "Deny", "Permit", "Federal, Public, CISCP (TLP:GREEN)"],
    [
      [CYBER_THREAT],
      ["AIS", "CISCP"],
      NONFED,
      "Deny",
      "Deny",
      "Federal, Public, CISCP (TLP:AMBER)",
    ],
    [[CYBER_THREAT], [], [], "Deny", "Deny", "Federal"],
  ])("reads %j shared with %j as its destination", (formal, share, rules, usage, sharing, want) => {
    expect(determineAcsDestination(extension(formal, share, rules), usage, sharing)).toBe(want);
  });

  it("falls back to Federal when the marking fits no wider destination", () => {
    // Publicly releasable but still restricted
    expect(determineAcsDestination(extension(["PUBREL"], []), "Permit", "Deny")).toBe("Federal");
    // Publicly releasable never combines with AIS/CISCP shareability
    expect(determineAcsDestination(extension(["PUBREL"], ["AIS"]), "Deny", "Permit")).toBe(
      "Federal",
    );
    // Amber needs further sharing limited to non-federal entities
    expect(determineAcsDestination(extension([CYBER_THREAT], ["AIS"]), "Deny", "Deny")).toBe(
      "Federal",
    );
    const widerRule = [{ rule_effect: "permit", sharing_scope: ["NONFED", "SECTOR"] }];
    expect(
      determineAcsDestination(extension([CYBER_THREAT], ["AIS"], widerRule), "Deny", "Deny"),
    ).toBe("Federal");
    // Usage must be denied by default for AIS/CISCP sharing
    expect(determineAcsDestination(extension([CYBER_THREAT], ["AIS"]), "Permit", "Permit")).toBe(
      "Federal",
    );
    // Unknown shareability is not a destination
    expect(
      determineAcsDestination(extension([CYBER_THREAT], ["AIS,CISCP"]), "Deny", "Permit"),
    ).toBe("Federal");
  });
});

describe("destination TLP", () => {
  it("maps each destination to its TLP marking", () => {
    expect(tlpForDestination("Federal")).toBe("");
    expect(tlpForDestination("")).toBe("");
    expect(tlpForDestination("Federal, Public (TLP:CLEAR)")).toBe("TLP:CLEAR");
    expect(tlpForDestination("Federal, CISCP (TLP:GREEN)")).toBe("TLP:GREEN");
    expect(tlpForDestination("Federal, Public, CISCP (TLP:AMBER)")).toBe("TLP:AMBER");
  });

  it("resolves the TLP 2.0 marking-definition ID", () => {
    const amber = TLP20_OPTIONS.find((option) => option.name === "TLP:AMBER");
    expect(tlpMarkingIdForDestination("Federal, Public (TLP:AMBER)")).toBe(amber?.id);
    expect(tlpMarkingIdForDestination("Federal")).toBeUndefined();
  });
});

describe("storeAcsDestination", () => {
  it("adds to the destinations already remembered", () => {
    storeAcsDestination("marking-definition--one", "Federal");
    storeAcsDestination("marking-definition--two", "Federal, Public (TLP:GREEN)");
    expect(JSON.parse(localStorage.getItem("acs-type") ?? "{}")).toEqual({
      "marking-definition--one": "Federal",
      "marking-definition--two": "Federal, Public (TLP:GREEN)",
    });
  });
});
