import { QuestionBase } from "../question-base";

export class StringArrayQuestion extends QuestionBase<string[]> {
  override controlType = "string-array";
}
