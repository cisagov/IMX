import { QuestionBase } from "../question-base";

export class LanguageContentQuestion extends QuestionBase<string> {
  override controlType = "language-content";
}
