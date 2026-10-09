import { QuestionBase } from "../question-base";

export class SightingQuestion extends QuestionBase<string> {
  override controlType = "sighting";
}
