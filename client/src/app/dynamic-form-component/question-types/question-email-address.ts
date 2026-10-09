import { QuestionBase, QuestionOptions } from "../question-base";

export class EmailQuestion extends QuestionBase<string> {
  override controlType = "email-address";
  emailAddressType: string = "";

  constructor(options: QuestionOptions<string> & { emailAddressType?: string } = {}) {
    super(options);
    this.emailAddressType = options.emailAddressType || "";
  }
}
