import { QuestionBase } from "../question-base";

export class RelationshipQuestion extends QuestionBase<string[]> {
  override controlType = "rel-type";
}
