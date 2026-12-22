import "@angular/compiler";
import { describe, expect, it, vi } from "vitest";
import { of } from "rxjs";
import { HttpHeaders } from "@angular/common/http";
import { v5 as uuidV5 } from "uuid";
import { StixService } from "./stix-service.service";

function service(): StixService {
  const instance = Object.create(StixService.prototype) as StixService;
  instance.stringArrays = new Map();
  instance.extensions = [];
  Object.assign(instance, { taxiiService: { selectedTaxiiServer: "default" } });
  return instance;
}

describe("STIX service contracts", () => {
  it("formats a timezone through the bundled moment-timezone integration", () => {
    expect(service().showTimezoneAndOffset("Etc/UTC")).toBe("Etc/UTC - (GMT+00:00)");
  });

  it("preserves zero ports in deterministic observable IDs", () => {
    const id = service().getUUIDFrIdContributingProperties({
      type: "network-traffic",
      src_port: "0",
    });
    expect(id).toBe(uuidV5('{"src_port":0}', "00abedb4-aa42-466c-9c01-fed23315a9b7"));
  });

  it("uses URL values consistently for authored and imported observables", () => {
    const instance = service();
    const first = instance.getUUIDFrIdContributingProperties({
      type: "url",
      url_value: "https://example.org/a",
    });
    expect(
      instance.getUUIDFrIdContributingPropertiesVT({ type: "url", value: "https://example.org/a" }),
    ).toBe(first);
    expect(
      instance.getUUIDFrIdContributingPropertiesVT({ type: "url", value: "https://example.org/b" }),
    ).not.toBe(first);
  });

  it("merges translated fields without losing escaping or structured values", () => {
    const instance = service();
    const result = instance.convertLanguageContentsToObject([
      { lang: "fr", fields: { "[fr] name": 'A "quoted" name' } },
      {
        lang: "fr",
        fields: { "[fr] description": "Line one\nLine two", "[fr] labels": ["one", "two"] },
      },
    ]);
    expect(result).toEqual({
      fr: { name: 'A "quoted" name', description: "Line one\nLine two", labels: ["one", "two"] },
    });
    expect(instance.convertLanguageContentsToRawData(result).fields["[fr] labels"]).toEqual([
      "one",
      "two",
    ]);
  });

  it("loads a certificate on the first request and reuses it on subsequent requests", async () => {
    const instance = service();
    const get = vi.fn(() => of({ data: { pkcs10: "certificate-authorization" } }));
    Object.assign(instance, {
      envService: { imxServerUrl: "https://example.org" },
      httpClient: { get },
    });
    const header = new HttpHeaders({ Authorization: "Basic original" });
    expect((await instance.getCertHeader(header)).get("Authorization")).toBe(
      "certificate-authorization",
    );
    expect((await instance.getCertHeader(header)).get("Authorization")).toBe(
      "certificate-authorization",
    );
    expect(get).toHaveBeenCalledTimes(1);
    expect(header.get("Authorization")).toBe("Basic original");
  });
});
