import { QuestionBase } from "../question-base";

export class PhaseNameQuestion extends QuestionBase<string[]> {
  override controlType = "phase-name";
}
