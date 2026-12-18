import { blockNonDigit, isValidConfidence } from "./confidence.utils";

describe("confidence utils", () => {
  it("accepts only whole numbers from 0 to 100", () => {
    for (const value of [0, 50, 100, "7"]) expect(isValidConfidence(value)).toBe(true);
    for (const value of [-1, 101, 50.5, "1e2", "", "05"])
      expect(isValidConfidence(value)).toBe(false);
  });

  it("blocks non-digit keys but not shortcuts or navigation", () => {
    const press = (key: string, init: KeyboardEventInit = {}) => {
      const event = new KeyboardEvent("keydown", { key, cancelable: true, ...init });
      blockNonDigit(event);
      return event.defaultPrevented;
    };
    expect(press("5")).toBe(false);
    expect(press("Backspace")).toBe(false);
    expect(press("v", { ctrlKey: true })).toBe(false);
    for (const key of ["a", ".", "-", "e", "+"]) expect(press(key)).toBe(true);
  });
});
