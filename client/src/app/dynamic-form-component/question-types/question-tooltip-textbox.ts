import { QuestionBase } from "../question-base";

export class TooltipTextboxQuestion extends QuestionBase<string> {
  override controlType = "tooltip-textbox";
}
