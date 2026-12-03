import { describe, expect, it } from "vitest";
import { getDetectionBadgeClass, getDetectionBadgeText } from "./vt-dialog.utils";

describe("detection badges", () => {
  it("is red when any engine flags malicious", () => {
    const stats = { malicious: 3, suspicious: 1, undetected: 60, harmless: 28 };
    expect(getDetectionBadgeClass(stats)).toBe("badge bg-danger");
    expect(getDetectionBadgeText(stats)).toBe("3/92 detections (1 suspicious)");
  });

  it("is yellow and names the suspicious count when only suspicious", () => {
    const stats = { malicious: 0, suspicious: 1, undetected: 61, harmless: 30 };
    expect(getDetectionBadgeClass(stats)).toBe("badge bg-warning text-dark");
    expect(getDetectionBadgeText(stats)).toBe("0/92 detections (1 suspicious)");
  });

  it("is green when clean", () => {
    const stats = { malicious: 0, suspicious: 0, undetected: 62, harmless: 30 };
    expect(getDetectionBadgeClass(stats)).toBe("badge bg-success");
    expect(getDetectionBadgeText(stats)).toBe("0/92 detections");
  });

  it("treats missing counts as 0", () => {
    const stats = { undetected: 62 };
    expect(getDetectionBadgeClass(stats)).toBe("badge bg-success");
    expect(getDetectionBadgeText(stats)).toBe("0/62 detections");
  });
});
