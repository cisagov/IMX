import { QuestionBase } from "../question-base";

export class KillChainQuestion extends QuestionBase<string[]> {
  override controlType = "kill-chain";
}
