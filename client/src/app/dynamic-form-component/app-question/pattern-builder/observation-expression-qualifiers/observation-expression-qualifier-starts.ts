import { ObservationExpressionQualifier } from "./observation-expression-qualifier";

export class StartsQualifier extends ObservationExpressionQualifier {
  public startDate?: Date | null;
  public endDate?: Date | null;

  public constructor() {
    super("START");
  }

  public getDisplayForQualifier(): string {
    // Dates are unset until the user picks them; the live preview renders before that
    return `START t'${this.startDate?.toISOString() ?? "…"}' STOP t'${this.endDate?.toISOString() ?? "…"}'`;
  }

  // Data1 = Start Date
  public setQualifierData1(startDate: Date | null): void {
    this.startDate = startDate;
  }

  // Data2 = End Date
  public setQualifierData2(endDate: Date | null): void {
    this.endDate = endDate;
  }
}
