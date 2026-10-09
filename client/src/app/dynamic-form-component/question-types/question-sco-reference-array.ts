import { QuestionBase } from "../question-base";

export class SCOReferenceArrayQuestion extends QuestionBase<string[]> {
  override controlType = "sco-reference-array";
}
