import { QuestionBase } from "../question-base";

export class FileFieldUploadQuestion extends QuestionBase<string> {
  override controlType = "file-field-upload";
}
