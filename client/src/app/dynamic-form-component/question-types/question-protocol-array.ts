import { QuestionBase } from "../question-base";

export class ProtocolArrayQuestion extends QuestionBase<string[]> {
  override controlType = "protocol-array";
}
