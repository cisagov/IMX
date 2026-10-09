import { QuestionBase } from "../question-base";

export class MimeQuestion extends QuestionBase<string> {
  override controlType = "mime";
}
