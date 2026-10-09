import { QuestionBase } from "../question-base";

export class NonBlankDropdownQuestion extends QuestionBase<string> {
  override controlType = "nonblankdropdown";
}
