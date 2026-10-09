import { QuestionBase } from "../question-base";

export class IndicatorPatternQuestion extends QuestionBase<string> {
  override controlType = "pattern";
}
