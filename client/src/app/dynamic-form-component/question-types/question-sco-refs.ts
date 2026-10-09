import { QuestionBase } from "../question-base";

export class SCORefsQuestion extends QuestionBase<string[]> {
  override controlType = "sco-refs";
}
