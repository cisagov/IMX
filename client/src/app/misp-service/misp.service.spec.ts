import "@angular/compiler";
import { HttpClient, HttpHeaders } from "@angular/common/http";
import { of, throwError } from "rxjs";
import { describe, expect, it, vi } from "vitest";
import type { EnvService } from "../env-service/env.service";
import { MispService } from "./misp.service";
import { MispStixService } from "../misp-stix-service/misp-stix.service";
import { SubmissionsService } from "../submissions-service/submissions.service";
import { PublishModalComponent } from "../bundle/publish-modal/publish-modal.component";

const env = {
  imxServerUrl: "https://imx.example/api",
  getImxServerHttpOptions: () => ({
    headers: new HttpHeaders({ "Content-Type": "application/json" }),
  }),
} as unknown as EnvService;

describe("MISP response contracts", () => {
  it("normalizes incomplete events, ignores absent events and merges duplicate matches", async () => {
    const event = { id: 42, info: "Matching event" };
    const post = vi.fn(() =>
      of([
        { value: "missing", misp: {} },
        { value: "1.2.3.4", misp: { Event: event } },
        { value: "5.6.7.8", misp: { Event: { id: "42" } } },
        { value: "5.6.7.8", misp: { Event: { id: 42 } } },
      ]),
    );
    const service = new MispService(env, { post } as unknown as HttpClient);
    const results = await service.searchMisp([{ value: "1.2.3.4" }]);
    expect(results).toHaveLength(1);
    expect(results[0]?.additionalValues).toEqual([{ value: "5.6.7.8" }]);
    expect(results[0]?.misp.Attribute).toEqual([]);
    expect(results[0]?.stix.objects).toEqual([]);
    expect(event).toEqual({ id: 42, info: "Matching event" });
  });

  it("imports the raw STIX bundle from the authenticated API conversion route", async () => {
    const bundle = { type: "bundle", objects: [] };
    const post = vi.fn((_url: string, _body: unknown, _options: { headers: HttpHeaders }) =>
      of(bundle),
    );
    const service = new MispStixService({ post } as unknown as HttpClient, env);
    expect(await service.mispToStix('{"Event":{"id":42}}')).toEqual(bundle);
    expect(post.mock.calls[0]?.[0]).toBe("https://imx.example/api/misp-to-stix");
    expect(post.mock.calls[0]?.[1]).toEqual({ Event: { id: 42 } });
    expect(post.mock.calls[0]?.[2].headers.get("Content-Type")).toBe("application/json");
  });

  it("exports the raw MISP event through the same API and renders it in the bundle editor", async () => {
    const event = { info: "Converted report", Attribute: [] };
    const post = vi.fn((_url: string, _body: unknown, _options: { headers: HttpHeaders }) =>
      of(event),
    );
    const service = new MispStixService({ post } as unknown as HttpClient, env);
    const component = Object.create(PublishModalComponent.prototype) as PublishModalComponent;
    const bundle = { type: "bundle", objects: [] };
    Object.assign(component, {
      bundle,
      mispStix: service,
      mispProducer: "IMX",
      reportName: "Converted report",
      mispJson: "",
      expandMisp: true,
    });

    component["convertStixToMisp"]();
    await vi.waitFor(() => expect(component["loadingMisp"]).toBe(false));

    expect(post.mock.calls[0]?.[0]).toBe("https://imx.example/api/stix-to-misp");
    expect(post.mock.calls[0]?.[1]).toEqual({
      bundle,
      title: "Converted report",
      producer: "IMX",
    });
    expect(post.mock.calls[0]?.[2].headers.get("Content-Type")).toBe("application/json");
    expect(JSON.parse(component["mispJson"])).toEqual(event);
    expect(component["expandMisp"]).toBe(false);
  });

  it("rejects conversion and submission lookup failures instead of treating them as success or hanging", async () => {
    const error = new Error("server unavailable");
    const http = {
      post: vi.fn(() => throwError(() => error)),
      get: vi.fn(() => throwError(() => error)),
    } as unknown as HttpClient;
    await expect(new MispStixService(http, env).mispToStix("{}")).rejects.toBe(error);
    await expect(new SubmissionsService(http, env).getSubmissionByID("doc/1")).rejects.toBe(error);
  });
});
