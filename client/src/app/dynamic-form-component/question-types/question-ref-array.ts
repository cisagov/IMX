import { QuestionBase } from "../question-base";

export class RefArrayQuestion extends QuestionBase<string[]> {
  override controlType = "ref-array";
}
