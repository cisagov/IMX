import { QuestionBase } from "../question-base";

export class DropdownSumQuestion extends QuestionBase<string> {
  override controlType = "dropdownsum";
}
