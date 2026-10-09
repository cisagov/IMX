import { QuestionBase } from "../question-base";

export class SightingArrayQuestion extends QuestionBase<string[]> {
  override controlType = "sighting-array";
}
