import { describe, expect, it } from "vitest";
import { readTaxiiStatus, serverErrorMessage, toApiError } from "./api";
import { readAcsExtension } from "./stix";
import { buildAuditLog } from "./logging";

describe("service response boundaries", () => {
  it("preserves nested TAXII errors without assuming thrown values are HTTP responses", () => {
    expect(
      toApiError({ status: 403, error: { description: "Collection is read-only" } }),
    ).toMatchObject({
      status: 403,
      description: "Collection is read-only",
    });
    expect(toApiError(new Error("Disconnected"))).toMatchObject({
      status: 0,
      message: "Disconnected",
    });
    expect(toApiError(null).message).toBe("Unknown error");
    expect(toApiError("Unavailable").message).toBe("Unavailable");
  });

  it("reads the server's error message from JSON and text-mode responses", () => {
    expect(serverErrorMessage({ error: { message: "Parsed" } })).toBe("Parsed");
    expect(serverErrorMessage({ error: '{"message":"From text"}' })).toBe("From text");
    expect(serverErrorMessage({ error: "<html>Bad gateway</html>" })).toBeUndefined();
    expect(serverErrorMessage({ error: "null" })).toBeUndefined();
    expect(serverErrorMessage({ error: { message: 42 } })).toBeUndefined();
    expect(serverErrorMessage(new Error("Disconnected"))).toBeUndefined();
    expect(serverErrorMessage(null)).toBeUndefined();
  });

  it("distinguishes a publication response from an HTTP status wrapper", () => {
    expect(readTaxiiStatus({ status: 200 })).toBeUndefined();
    const successes = [{ id: "indicator--saved" }];
    expect(
      readTaxiiStatus({ id: "request-id", status: "complete", successes, success_count: 1 }),
    ).toMatchObject({
      id: "request-id",
      status: "complete",
      successes,
      success_count: 1,
      failure_count: 0,
    });
  });

  it("keeps valid ACS sharing scopes and ignores malformed list values", () => {
    expect(readAcsExtension(null)).toBeNull();
    expect(
      readAcsExtension({
        policy_reference: "privdefault=deny&sharedefault=deny",
        control_set: { shareability: ["AIS", 1] },
        further_sharing: [{ rule_effect: "permit", sharing_scope: ["NONFED"] }, null],
      }),
    ).toMatchObject({
      control_set: { formal_determination: [], shareability: ["AIS"] },
      further_sharing: [{ rule_effect: "permit", sharing_scope: ["NONFED"] }],
    });
  });

  it("records request status while omitting query response bodies", () => {
    const log = buildAuditLog(
      { action: "query" },
      { status: 200, body: { sensitive: true } },
      "analyst",
    );
    expect(log.resp).toEqual({ http_status: 200 });
    expect(log.log_level).toBe("SUCCESS");
    expect(buildAuditLog({ action: "publish" }, { status: "pending" }, "analyst").resp).toEqual({
      status: "pending",
    });
  });
});
