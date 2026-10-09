import { QuestionBase } from "../question-base";

export class StringDictQuestion extends QuestionBase<string[]> {
  override controlType = "string-dict";
}
