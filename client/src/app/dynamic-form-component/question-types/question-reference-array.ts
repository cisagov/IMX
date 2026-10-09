import { QuestionBase } from "../question-base";

export class ReferenceArrayQuestion extends QuestionBase<string[]> {
  override controlType = "reference-array";
}
