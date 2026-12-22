import type { Destination } from "@app/dialogs/analyst1-dialog/acs-types";
import { TLP20_OPTIONS } from "@app/tlpMarkingDef";
import type { AcsExtension } from "@app/types/stix";

export type DestinationTlp = "" | "TLP:CLEAR" | "TLP:GREEN" | "TLP:AMBER";

interface SharedDestination {
  green: Destination;
  amber: Destination;
}

const PUBLIC: SharedDestination = {
  green: "Federal, Public (TLP:GREEN)",
  amber: "Federal, Public (TLP:AMBER)",
};
const CISCP: SharedDestination = {
  green: "Federal, CISCP (TLP:GREEN)",
  amber: "Federal, CISCP (TLP:AMBER)",
};
const PUBLIC_AND_CISCP: SharedDestination = {
  green: "Federal, Public, CISCP (TLP:GREEN)",
  amber: "Federal, Public, CISCP (TLP:AMBER)",
};

/** The destinations a control set's shareability opens up beyond Federal, if any. */
function sharedDestination(shareability: string[]): SharedDestination | undefined {
  const ais = shareability.includes("AIS");
  const ciscp = shareability.includes("CISCP");
  if (shareability.length === 2 && ais && ciscp) return PUBLIC_AND_CISCP;
  if (shareability.length === 1 && ais) return PUBLIC;
  if (shareability.length === 1 && ciscp) return CISCP;
  return undefined;
}

/**
 * Work out which destination an ACS marking describes.
 * @param usagePermission the marking's default usage permission, "Permit" or "Deny"
 * @param furtherSharing the marking's default further sharing, "Permit" or "Deny"
 */
export function determineAcsDestination(
  acs: AcsExtension,
  usagePermission: string,
  furtherSharing: string,
): Destination {
  const shareability = acs.control_set?.shareability;
  const publiclyReleasable = acs.control_set?.formal_determination?.includes("PUBREL") ?? false;

  if (publiclyReleasable) {
    const unrestricted = usagePermission === "Permit" && furtherSharing === "Permit";
    if (unrestricted && !shareability?.length) return "Federal, Public (TLP:CLEAR)";
    return "Federal";
  }

  if (usagePermission !== "Deny" || !shareability) return "Federal";

  const shared = sharedDestination(shareability);
  if (!shared) return "Federal";
  if (furtherSharing !== "Deny") return shared.green;

  const nonFederalOnly =
    acs.further_sharing?.length > 0 &&
    acs.further_sharing.every(
      (rule) =>
        rule.rule_effect === "permit" &&
        rule.sharing_scope.length === 1 &&
        rule.sharing_scope.includes("NONFED"),
    );
  return nonFederalOnly ? shared.amber : "Federal";
}

/** The TLP marking that goes with a destination; Federal-only has none. */
export function tlpForDestination(destination: Destination): DestinationTlp {
  if (destination.endsWith("(TLP:CLEAR)")) return "TLP:CLEAR";
  if (destination.endsWith("(TLP:GREEN)")) return "TLP:GREEN";
  if (destination.endsWith("(TLP:AMBER)")) return "TLP:AMBER";
  return "";
}

/** The TLP 2.0 marking-definition ID that goes with a destination, if any. */
export function tlpMarkingIdForDestination(destination: Destination): string | undefined {
  const tlp = tlpForDestination(destination);
  return tlp ? TLP20_OPTIONS.find((option) => option.name === tlp)?.id : undefined;
}

/** Remember which destination an ACS marking was generated for, so the bundle can label it. */
export function storeAcsDestination(markingId: string, destination: Destination): void {
  const stored = localStorage.getItem("acs-type");
  const destinations: Record<string, string> = stored ? JSON.parse(stored) : {};
  destinations[markingId] = destination;
  localStorage.setItem("acs-type", JSON.stringify(destinations));
}
