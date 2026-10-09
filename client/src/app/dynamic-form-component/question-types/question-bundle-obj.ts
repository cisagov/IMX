import { QuestionBase } from "../question-base";

export class BundleObjectsQuestion extends QuestionBase<string[]> {
  override controlType = "bundle-obj";
}
