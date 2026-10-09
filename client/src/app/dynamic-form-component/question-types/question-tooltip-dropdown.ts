import { QuestionBase } from "../question-base";

export class TooltipDropdownQuestion extends QuestionBase<string> {
  override controlType = "tooltip-dropdown";
}
