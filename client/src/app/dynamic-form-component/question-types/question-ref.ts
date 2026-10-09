import { QuestionBase } from "../question-base";

export class RefQuestion extends QuestionBase<string> {
  override controlType = "ref";
}
