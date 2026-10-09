import { QuestionBase } from "../question-base";

export class LanguageContentsQuestion extends QuestionBase<string> {
  override controlType = "language-contents";
}
