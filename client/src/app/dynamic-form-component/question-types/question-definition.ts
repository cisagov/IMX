import { QuestionBase } from "../question-base";

export class DefinitionQuestion extends QuestionBase<string> {
  override controlType = "definition";
}
