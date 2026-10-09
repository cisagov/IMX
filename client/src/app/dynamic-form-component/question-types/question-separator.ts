import { QuestionBase } from "../question-base";

export class QuestionSeparator<_T> extends QuestionBase<string> {
  override controlType = "separator";
}
