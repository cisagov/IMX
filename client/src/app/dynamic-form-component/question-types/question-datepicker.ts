import { QuestionBase } from "../question-base";

export class DatetimeQuestion extends QuestionBase<string> {
  override controlType = "datetime";
}
