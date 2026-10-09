import "@angular/compiler";
import { MatDialog } from "@angular/material/dialog";
import { NgbActiveModal } from "@ng-bootstrap/ng-bootstrap";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GlobalTlpComponent } from "./global-tlp.component";
import type { StixService } from "../stix-service.service";
import type { TlpOption } from "../types/stix";

afterEach(() => vi.useRealTimers());

it("keeps the existing selection in the confirmed result", () => {
  const option: TlpOption = {
    key: "TLP:GREEN",
    value: "marking-definition--green",
    name: "TLP:GREEN",
    css: "",
    short: "green",
  };
  const close = vi.fn();
  const component = new GlobalTlpComponent(
    {
      objectMarkingReferences: [option.value],
      clearTlpPerVersion: vi.fn(),
    } as unknown as StixService,
    {} as MatDialog,
    { close } as unknown as NgbActiveModal,
  );
  component.tlp_options = [option];
  component.selectTLP(option.key);
  component.confirm();
  expect(close).toHaveBeenCalledWith({ type: "confirm", data: option, applyToAll: false });
});

describe("TLP inference", () => {
  it("finds the strictest marking even when another marking is first", () => {
    vi.useFakeTimers();
    const options: TlpOption[] = [
      { key: "TLP:CLEAR", value: "clear", name: "clear", css: "", short: "clear" },
      { key: "TLP:RED", value: "red", name: "red", css: "", short: "red" },
    ];
    const service = {
      objectMarkingReferences: [],
      clearTlpPerVersion: vi.fn(),
      countTLP: () => [],
      bundle: { objects: [{ object_marking_refs: ["non-tlp-marking", "clear", "red"] }] },
    };
    const component = new GlobalTlpComponent(
      service as unknown as StixService,
      {} as MatDialog,
      {} as NgbActiveModal,
    );
    component.tlp_options = options;
    component.autoSetTLP();
    vi.runAllTimers();
    expect(component.selectedTlpOption?.value).toBe("red");
  });
});
