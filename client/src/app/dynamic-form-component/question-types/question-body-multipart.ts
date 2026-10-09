import { QuestionBase } from "../question-base";

export class BodyMultipartQuestion extends QuestionBase<string> {
  override controlType = "body-multipart";
}
