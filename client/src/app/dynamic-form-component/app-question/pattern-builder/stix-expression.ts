export abstract class StixExpression {
  abstract comparisonOperator: string;

  abstract getDisplayForExpression(): string;
}
