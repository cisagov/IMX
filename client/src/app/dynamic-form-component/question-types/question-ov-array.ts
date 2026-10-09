import { QuestionBase } from "../question-base";

export class OpenVocabArrayQuestion extends QuestionBase<string[]> {
  override controlType = "ov-array";
}
