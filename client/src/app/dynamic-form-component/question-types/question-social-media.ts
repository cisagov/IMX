import { QuestionBase, QuestionOptions } from "../question-base";

export class SocialQuestion extends QuestionBase<string> {
  override controlType = "social-media";
  socialMediaType: string = "";

  constructor(options: QuestionOptions<string> & { socialMediaType?: string } = {}) {
    super(options);
    this.socialMediaType = options.socialMediaType || "";
  }
}
