import { QuestionBase } from "../question-base";

export class HybridArrayQuestion extends QuestionBase<string[]> {
  override controlType = "hybrid-array";
}
