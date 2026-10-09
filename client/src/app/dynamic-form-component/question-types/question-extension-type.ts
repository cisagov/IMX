import { QuestionBase } from "../question-base";

export class ExtensionTypeQuestion extends QuestionBase<string[]> {
  override controlType = "extension-type";
}
