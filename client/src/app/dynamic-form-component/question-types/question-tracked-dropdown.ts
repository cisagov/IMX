import { QuestionBase } from "../question-base";

export class TrackedDropdownQuestion extends QuestionBase<string> {
  override controlType = "tracked-dropdown";
}
