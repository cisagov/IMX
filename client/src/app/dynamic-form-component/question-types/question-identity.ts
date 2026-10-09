import { QuestionBase } from "../question-base";

export class IdentityQuestion extends QuestionBase<string> {
  override controlType = "identity";
}
