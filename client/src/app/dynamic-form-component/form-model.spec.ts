import { describe, expect, it } from "vitest";
import { FormModel } from "./form-model";
import { QuestionBase, requireQuestion } from "./question-base";

const validate = (questions: QuestionBase<unknown>[], data: Record<string, unknown>) =>
  Reflect.apply(FormModel.prototype.isFormValid, {}, [questions, data]);

describe("required form values", () => {
  it("accepts false and zero while rejecting missing values", () => {
    const questions = [new QuestionBase({ key: "field", required: true })];
    expect(validate(questions, { field: false })).toBe(true);
    expect(validate(questions, { field: 0 })).toBe(true);
    for (const field of [undefined, null, "", []]) {
      expect(validate(questions, { field })).toBe(false);
    }
  });

  it("rejects identity details without a contact when a service is absent", () => {
    expect(validate([], { type: "identity", first_name: "Ada" })).toBe(false);
  });

  it("reports a missing question contract explicitly", () => {
    expect(() => requireQuestion([], "id")).toThrow("Missing question definition: id");
  });
});
