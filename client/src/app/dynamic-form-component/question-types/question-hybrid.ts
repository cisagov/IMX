import { QuestionBase } from "../question-base";

export class HybridQuestion extends QuestionBase<string> {
  override controlType = "hybrid";
}
