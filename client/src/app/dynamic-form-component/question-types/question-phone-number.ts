import { QuestionBase, QuestionOptions } from "../question-base";

export class PhoneQuestion extends QuestionBase<string> {
  override controlType = "phone-number";
  phoneType: string = "";

  constructor(options: QuestionOptions<string> & { phoneType?: string } = {}) {
    super(options);
    this.phoneType = options.phoneType || "";
  }
}
