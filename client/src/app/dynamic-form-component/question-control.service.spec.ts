import "@angular/compiler";
import { QuestionControlService } from "./question-control.service";
import { QuestionBase } from "./question-base";
import { describe, it, expect } from "vitest";
import { FormGroup, FormControl } from "@angular/forms";

describe("QuestionControlService", () => {
  const service = new QuestionControlService();

  it("creates a FormGroup with all questions", () => {
    const questions: QuestionBase<any>[] = [
      new QuestionBase({ key: "a", required: false }),
      new QuestionBase({ key: "b", required: true, value: "x" }),
    ];
    const form = service.toFormGroup(questions);
    expect(form).toBeInstanceOf(FormGroup);
    expect(form.get("a")).toBeInstanceOf(FormControl);
    expect(form.get("b")).toBeInstanceOf(FormControl);
    expect((form.get("a") as FormControl).value).toBe("");
    expect((form.get("b") as FormControl).value).toBe("x");
  });

  it("adds Validators.required to required questions", () => {
    const questions: QuestionBase<any>[] = [new QuestionBase({ key: "c", required: true })];
    const form = service.toFormGroup(questions);
    const c = form.get("c") as FormControl;
    const errors = c.validator ? c.validator(c) : null;
    expect(errors).toEqual({ required: true });
  });
  it("preserves false and zero instead of coercing them to empty controls", () => {
    const form = service.toFormGroup([
      new QuestionBase({ key: "revoked", value: false }),
      new QuestionBase({ key: "confidence", value: 0 }),
    ]);
    expect(form.get("revoked")?.value).toBe(false);
    expect(form.get("confidence")?.value).toBe(0);
  });
});
