import { Component, OnInit, Inject } from "@angular/core";
import { MatDialogRef, MAT_DIALOG_DATA } from "@angular/material/dialog";
import {
  faSave,
  faArrowRight,
  faArrowLeft,
  faBan,
  faPlus,
  faUndo,
  faTrash,
  faCheck,
  faPen,
} from "@fortawesome/free-solid-svg-icons";
import { StixPattern } from "./pattern-builder-deps/stix-pattern";
import { ComparisonExpression } from "./pattern-builder-deps/comparison-expression";
import { ObservationExpression } from "./pattern-builder-deps/observation-expression";
import { StixService } from "src/app/stix-service.service";
import { Bundle } from "../../models/bundle";
import { COMPONENT_MAP } from "src/app/models/component-map";
import { FormModel } from "src/app/dynamic-form-component/form-model";
import { QuestionBase } from "src/app/dynamic-form-component/question-base";
import { HashArrayQuestion } from "src/app/dynamic-form-component/question-types/question-hash-array";
import { OpenVocabArrayQuestion } from "src/app/dynamic-form-component/question-types/question-ov-array";
import { ProtocolArrayQuestion } from "src/app/dynamic-form-component/question-types/question-protocol-array";
import { ReferenceArrayQuestion } from "src/app/dynamic-form-component/question-types/question-reference-array";
import { StringArrayQuestion } from "src/app/dynamic-form-component/question-types/question-string-array";
import { TooltipStringArrayQuestion } from "src/app/dynamic-form-component/question-types/question-tooltip-string-array";
import { RefArrayQuestion } from "src/app/dynamic-form-component/question-types/question-ref-array";
import { HybridArrayQuestion } from "src/app/dynamic-form-component/question-types/question-hybrid-array";
import { StringDictQuestion } from "src/app/dynamic-form-component/question-types/question-string-dict";
import { STIX_OBJECTS } from "src/app/models/stix-objects";
import { GuidedService } from "src/app/guided.service";

export interface patternBuilderData {
  page: number;
}

export interface PatternBuilderStep {
  n: number;
  label: string;
  help: string;
}

@Component({
  selector: "app-pattern-builder",
  templateUrl: "./pattern-builder.component.html",
  standalone: false,
})
export class PatternBuilderComponent implements OnInit {
  protected readonly faSave = faSave;
  protected readonly faArrowRight = faArrowRight;
  protected readonly faArrowLeft = faArrowLeft;
  protected readonly faBan = faBan;
  protected readonly faPlus = faPlus;
  protected readonly faUndo = faUndo;
  protected readonly faTrash = faTrash;
  protected readonly faCheck = faCheck;
  protected readonly faPen = faPen;

  protected pageSize: number = 4;
  protected page: number = 1;

  // Mirrors the STIX 2.1 §9.3 building blocks, one step per block
  protected readonly STEPS: PatternBuilderStep[] = [
    {
      n: 1,
      label: "Comparisons",
      help: "Compare a single property of a Cyber Observable to a constant, e.g. ipv4-addr:value = '198.51.100.1/32'.",
    },
    {
      n: 2,
      label: "Observations",
      help: "Join comparison expressions with AND / OR inside [ ]. Operands of an AND must be the same object type.",
    },
    {
      n: 3,
      label: "Combine",
      help: "Join observation expressions with AND, OR or FOLLOWEDBY. A single observation expression is also a valid pattern.",
    },
    {
      n: 4,
      label: "Qualify",
      help: "Pick a pattern and optionally restrict it with a qualifier: WITHIN, REPEATS or START / STOP.",
    },
  ];

  // In-progress builder for each step, kept when the user navigates away and back
  private readonly builderByPage: Record<
    number,
    {
      builder: ObservationExpression | null;
      objectTypes: string[];
      editing: ObservationExpression | null;
    }
  > = {};
  protected editingComparison: ComparisonExpression | null = null;
  protected editingObservation: ObservationExpression | null = null;

  protected currPropertyName: string = "";
  protected selectedComparisonOperator: string = "=";
  private selectedObservationOperator: string = "AND";
  private validationMessage: string = "";
  protected propertyNames: string[] = [];

  private readonly question: any = {
    readonly: true,
  };
  protected currObjectPath: any = null;
  protected comparisonConstant: any = null;

  protected scoBundleObjectSelected: any = null;

  protected filteredBundleObj: any[] = [];
  protected scoBundleObjects: any[] = [];
  private fullScoBundleObjects: any[] = [];
  private readonly addedObjects: (string | undefined)[] = [];

  protected selectedStixPatternBuilder: StixPattern | null = null;
  protected comparisonExpressions: ComparisonExpression[] = [];
  private comparisonExpressionObjectTypes: string[] = [];
  protected observationExpressions: ObservationExpression[] = [];
  protected patternExpressions: ObservationExpression[] = [];
  protected observationExpressionBuilder: ObservationExpression | null = null;
  protected observationExpressionError: string = "";
  protected bundle!: Bundle;

  protected readonly OBSERVATION_EXPRESSION_QUALIFIERS: string[] = [
    "",
    "WITHIN",
    "REPEATS",
    "START",
  ];
  protected readonly OBSERVATION_EXPRESSION_OPERATORS: string[] = ["AND", "OR", "FOLLOWEDBY"];
  private readonly COMPARISON_EXPRESSION_OPERATORS: string[] = ["AND", "OR"];
  private readonly COMPARISON_EXPRESSION_OPERATOR_DIFF: string[] = ["OR"];
  protected readonly COMPARISON_OPERATORS: string[] = [
    "=",
    "!=",
    ">",
    "<",
    "<=",
    ">=",
    "IN",
    "LIKE",
    "MATCHES",
  ];
  private readonly objectPaths = STIX_OBJECTS[1]["objects"];

  private readonly guidedCartSCOItems: any[] = [];

  protected observedDataObjects: any[] = [];
  protected observedDataObjectSelected: any = null;
  private observedDataObjectsRefs: any[] = [];

  protected selectedCyberObservableObject: any = null;

  constructor(
    protected readonly stixService: StixService,
    private readonly guidedService: GuidedService,
    private readonly dialogRef: MatDialogRef<PatternBuilderComponent>,
    @Inject(MAT_DIALOG_DATA) private readonly data: patternBuilderData,
  ) {
    this.resetStixPatternBuilder();
  }

  public ngOnInit(): void {
    this.bundle = this.stixService.bundle;

    if (this.scoBundleObjects.length === 0) {
      this.objectPaths.forEach((object) => {
        const bundleObj = this.bundle.objects.find(
          (bundleObj) => bundleObj && bundleObj.type === object.type,
        );
        if (bundleObj && !this.scoBundleObjects.some((x) => x.type === object.type)) {
          let tmpBundleObj = Object.assign({}, bundleObj);
          tmpBundleObj["displayName"] = object.displayName;
          this.scoBundleObjects.push(tmpBundleObj);
        } else {
          this.scoBundleObjects.push(object);
        }
      });

      this.fullScoBundleObjects = [...this.scoBundleObjects];
    }

    this.observedDataObjects = this.bundle.objects.filter((o) => o.type === "observed-data");

    if (this.stixService.guidedUI) {
      const scoObjects = this.objectPaths.reduce((arr, obj) => {
        arr.push(obj.type);
        return arr;
      }, [] as string[]);

      for (const page in this.guidedService.cart) {
        const guidedPage = this.guidedService.cart[page];

        for (const type in guidedPage) {
          const guidedType = guidedPage[type];

          for (const item of guidedType) {
            if (scoObjects.includes(item.type)) this.guidedCartSCOItems.push(item);
          }
        }
      }
    }
  }

  private clearObservedDataObj(): void {
    this.observedDataObjectSelected = null;
    this.observedDataObjectsRefs = [];
    this.scoBundleObjects = [...this.fullScoBundleObjects];
  }

  protected setObservedDataObj(event: any): void {
    if (event.target.value === "undefined") {
      this.clearObservedDataObj();
      this.refreshCyberObservable();
      return;
    }

    this.observedDataObjectsRefs = [];
    this.observedDataObjectSelected.object_refs.forEach((objRef: string) => {
      let bundleObj = this.bundle.objects.find((o) => objRef === o.id);
      if (bundleObj) {
        this.observedDataObjectsRefs.push(bundleObj);
      }
    });

    this.observedDataObjectsRefs.forEach((objRef) => {
      for (const key in objRef) {
        if (objRef.hasOwnProperty(key) && key.includes("_ref")) {
          let bundleObj = this.bundle.objects.find((o) => objRef[key] === o.id);
          if (bundleObj) {
            this.observedDataObjectsRefs.push(bundleObj);
          }
        }
      }
    });

    const tempScoBundleObjects = this.fullScoBundleObjects.filter((scoObj) =>
      this.observedDataObjectsRefs.some((o) => o.type === scoObj.type),
    );
    this.scoBundleObjects =
      tempScoBundleObjects.length > 0 ? tempScoBundleObjects : [...this.fullScoBundleObjects];
    this.refreshCyberObservable();
  }

  /** Relist the selected Cyber Observable's objects after the observed data filter changes, or clear it if its type is now hidden */
  private refreshCyberObservable(): void {
    if (!this.selectedCyberObservableObject) return;
    this.editingComparison = null;
    if (this.scoBundleObjects.includes(this.selectedCyberObservableObject)) {
      this.mapBundleObjToSCOObj(null);
      return;
    }
    this.selectedCyberObservableObject = null;
    this.currObjectPath = null;
    this.filteredBundleObj = [];
    this.scoBundleObjectSelected = null;
    this.propertyNames = [];
    this.currPropertyName = "";
    this.comparisonConstant = null;
  }

  /** Add selected comparison expression to the builder view for construction, or replace the one being edited */
  protected addComparisonExpression(): void {
    const expression = new ComparisonExpression(
      `${this.currObjectPath.type}:${this.currPropertyName}`,
      this.selectedComparisonOperator,
      this.comparisonConstant,
    );
    // No bundle object is selected when the type isn't in the bundle; keep addedObjects index-aligned anyway
    const objectId = this.scoBundleObjectSelected?.id;
    const index = this.editingComparison
      ? this.comparisonExpressions.indexOf(this.editingComparison)
      : -1;
    if (index > -1) {
      this.comparisonExpressions[index] = expression;
      this.addedObjects[index] = objectId;
    } else {
      this.comparisonExpressions.push(expression);
      this.addedObjects.push(objectId);
    }
    this.editingComparison = null;
  }

  /** Load a created comparison expression back into the step 1 form */
  protected editComparisonExpression(comparisonExpression: ComparisonExpression): void {
    const index = this.comparisonExpressions.indexOf(comparisonExpression);
    const separator = comparisonExpression.objectPathValue.indexOf(":");
    const type = comparisonExpression.objectPathValue.substring(0, separator);
    const propertyName = comparisonExpression.objectPathValue.substring(separator + 1);

    let scoObject = this.scoBundleObjects.find((obj) => obj.type === type);
    const objectId = this.addedObjects[index];
    if (
      !scoObject ||
      (objectId &&
        this.observedDataObjectSelected &&
        !this.observedDataObjectsRefs.some((o) => o.id === objectId))
    ) {
      // Type or object hidden by the observed data filter
      this.clearObservedDataObj();
      scoObject = this.scoBundleObjects.find((obj) => obj.type === type);
    }
    this.selectedCyberObservableObject = scoObject;
    this.mapBundleObjToSCOObj(null);

    const bundleObj = this.filteredBundleObj.find((obj) => obj.id === objectId);
    if (bundleObj) {
      this.scoBundleObjectSelected = bundleObj;
      this.setPropertyNames();
    }
    if (!this.propertyNames.includes(propertyName))
      this.propertyNames = [...this.propertyNames, propertyName];

    this.currPropertyName = propertyName;
    this.selectedComparisonOperator = comparisonExpression.comparisonOperator;
    // The constructor wraps the constant in single quotes
    this.comparisonConstant =
      comparisonExpression.comparisonOperator === "EXISTS"
        ? null
        : comparisonExpression.comparisonConstant.slice(1, -1);
    this.editingComparison = comparisonExpression;
  }

  protected cancelComparisonEdit(): void {
    this.editingComparison = null;
  }

  /**
   * This will add the comparison expression to the array once the user has added the appropriate operators
   *
   * @param comparisonExpression constructed comparison expression
   */
  protected addComparisonExpressionToObservationExpression(
    comparisonExpression: ComparisonExpression,
  ): void {
    if (!this.observationExpressionBuilder)
      this.observationExpressionBuilder = new ObservationExpression();

    this.observationExpressionBuilder.addExpression(comparisonExpression);

    this.comparisonExpressionObjectTypes.push(
      comparisonExpression.objectPathValue.substring(
        0,
        comparisonExpression.objectPathValue.indexOf(":"),
      ),
    );
    let currentComparisonExpression = this.observationExpressionBuilder;
    // I think more efficient than using while loop on nextObservation
    for (let i = 0; i < this.comparisonExpressionObjectTypes.length - 2; i++) {
      currentComparisonExpression = currentComparisonExpression.nextObservation!;
    }
    if (
      this.comparisonExpressionObjectTypes.length > 1 &&
      this.comparisonExpressionObjectTypes[this.comparisonExpressionObjectTypes.length - 1] !=
        this.comparisonExpressionObjectTypes[this.comparisonExpressionObjectTypes.length - 2]
    ) {
      currentComparisonExpression.comparisonOperator = "OR";
    }
  }

  /**
   * Step 3 - add an observation expression to the combination builder.
   * Observation expressions have no object path, so the step 2 type tracking doesn't apply.
   */
  protected addObservationExpressionToCombination(
    observationExpression: ObservationExpression,
  ): void {
    if (!this.observationExpressionBuilder)
      this.observationExpressionBuilder = new ObservationExpression();

    this.observationExpressionBuilder.addExpression(observationExpression);
  }

  /**
   * Add selected observation expression to the builder view for construction
   */
  protected addObservationExpression(): void {
    if (this.observationExpressionEnabled()) {
      this.saveBuilderTo(this.observationExpressions);
    }
  }

  /** Load a created observation (step 2) or combined (step 3) expression into the builder as a copy */
  protected editObservationExpression(observationExpression: ObservationExpression): void {
    const nodes = observationExpression.getExpressionArray();
    const copy = new ObservationExpression();
    nodes.forEach((node) => copy.addExpression(node.comparisonExpression!));
    copy
      .getExpressionArray()
      .forEach((node, i) => (node.comparisonOperator = nodes[i].comparisonOperator));

    this.observationExpressionBuilder = copy;
    this.comparisonExpressionObjectTypes =
      this.page === 2
        ? nodes.map(
            (node) =>
              (node.comparisonExpression as ComparisonExpression).objectPathValue.split(":")[0],
          )
        : [];
    this.observationExpressionError = "";
    this.editingObservation = observationExpression;
  }

  protected clearBuilder(): void {
    this.observationExpressionBuilder = null;
    this.comparisonExpressionObjectTypes = [];
    this.observationExpressionError = "";
    this.editingObservation = null;
  }

  /** Store the builder in the list (replacing the expression being edited) and start a fresh builder */
  private saveBuilderTo(expressions: ObservationExpression[]): void {
    if (!this.observationExpressionBuilder) return;
    const index = this.editingObservation ? expressions.indexOf(this.editingObservation) : -1;
    if (index > -1) expressions[index] = this.observationExpressionBuilder;
    else expressions.push(this.observationExpressionBuilder);
    this.clearBuilder();
  }

  /**
   * Final step - add observation expression to the stix builder for the final qualifiers prior to completion
   *
   * @param observationExpression previously constructed observation expression
   */
  protected addObservationExpressionToStixPattern(
    observationExpression: ObservationExpression,
  ): void {
    this.selectedStixPatternBuilder = new StixPattern();
    this.selectedStixPatternBuilder.observationExpression = observationExpression;
  }

  /**
   * Add selected observation expression to the builder view for construction
   */
  protected addPatternExpression(): void {
    this.saveBuilderTo(this.patternExpressions);
  }

  private buildPropertyNames(question: QuestionBase<any>, baseType: string): string[] {
    const refValues: string[] = [];
    // Only include single quotes if the property has a dash ('-') or full stop ('.')
    let formattedQuestion = question.key;
    if (question.key.includes("-") || question.key.includes("."))
      formattedQuestion = `'${formattedQuestion}'`;

    if (baseType) formattedQuestion = `${baseType}.${formattedQuestion}`;

    if (this.scoBundleObjectSelected) {
      switch (question.constructor) {
        case HashArrayQuestion: {
          let typedQuestion = question as HashArrayQuestion;
          for (let j = 0; j < typedQuestion.hashes.length; j++) {
            if (this.scoBundleObjectSelected.hashes[typedQuestion.hashes[j]] === undefined)
              continue;
            // Only include single quotes if the property has a dash ('-') or full stop ('.')
            let formattedHash = typedQuestion.hashes[j];
            if (formattedHash.includes("-") || formattedHash.includes("."))
              formattedHash = `'${formattedHash}'`;
            refValues.push(`${formattedQuestion}.${formattedHash}`);
          }

          break;
        }
        case OpenVocabArrayQuestion:
        case ProtocolArrayQuestion: {
          let typedQuestion = question as ProtocolArrayQuestion;

          for (let j = 0; j < typedQuestion.options.length; j++) {
            if (!this.scoBundleObjectSelected.protocols.includes(typedQuestion.options[j].key))
              continue;
            let formattedOption = typedQuestion.options[j].key;
            if (formattedOption.includes("-") || formattedOption.includes("."))
              formattedOption = `'${formattedOption}'`;

            refValues.push(`${formattedQuestion}[${j}].${formattedOption}`);
          }

          break;
        }
        case ReferenceArrayQuestion:
        case StringArrayQuestion:
        case TooltipStringArrayQuestion: {
          let typedQuestion = question as TooltipStringArrayQuestion;
          this.scoBundleObjectSelected[typedQuestion.key].forEach((elem: any) => {
            refValues.push(`${formattedQuestion}.${elem}`);
          });

          break;
        }
        case RefArrayQuestion: {
          let typedQuestion = question as RefArrayQuestion;
          for (let j = 0; j < this.scoBundleObjectSelected[typedQuestion.key].length; j++) {
            let formattedOption = this.scoBundleObjectSelected[typedQuestion.key][j];
            refValues.push(`${formattedQuestion}.${formattedOption}`);
          }

          break;
        }
        case HybridArrayQuestion: {
          // No values are in the array so we are using the preselector for all items
          let typedQuestion = question as HybridArrayQuestion;
          this.scoBundleObjectSelected[typedQuestion.key].forEach((elem: any) => {
            refValues.push(`${formattedQuestion}.${elem}`);
          });

          break;
        }
        case StringDictQuestion: {
          let typedQuestion = question as StringDictQuestion;
          const currSelected = this.scoBundleObjectSelected[typedQuestion.key];
          for (const key in currSelected) {
            refValues.push(`${formattedQuestion}.${key}`);
          }
          break;
        }
        default:
          refValues.push(`${formattedQuestion}`);
      }
    } else {
      refValues.push(`${formattedQuestion}`);
    }
    return refValues;
  }

  protected cancelModal(): void {
    this.dialogRef.close();
  }

  private clickContinue(): void {
    this.selectedStixPatternBuilder = null;
  }

  protected deleteExpression(
    compExpIndex: number | null = null,
    observeExpIndex: number | null = null,
    patternExpIndex: number | null = null,
  ): void {
    if (compExpIndex !== null) {
      if (this.comparisonExpressions[compExpIndex] === this.editingComparison)
        this.editingComparison = null;
      this.comparisonExpressions.splice(compExpIndex, 1);
      this.addedObjects.splice(compExpIndex, 1);
    }

    if (observeExpIndex !== null) {
      if (this.observationExpressions[observeExpIndex] === this.editingObservation)
        this.editingObservation = null;
      this.observationExpressions.splice(observeExpIndex, 1);
    }

    if (patternExpIndex !== null) {
      if (this.patternExpressions[patternExpIndex] === this.editingObservation)
        this.editingObservation = null;
      this.patternExpressions.splice(patternExpIndex, 1);
    }
  }

  protected disableContinue(): boolean {
    return this.stepBlocked(this.page);
  }

  /** Whether the user can't move past the given step yet */
  private stepBlocked(step: number): boolean {
    switch (step) {
      case 1:
        return this.comparisonExpressions.length === 0 && this.observationExpressions.length === 0;
      case 2:
        return this.observationExpressions.length === 0;
      case 3:
        return this.patternExpressions.length === 0;
      default:
        return false;
    }
  }

  private stepCount(step: number): number {
    return (
      [this.comparisonExpressions, this.observationExpressions, this.patternExpressions][step - 1]
        ?.length ?? 0
    );
  }

  protected isStepDone(step: number): boolean {
    if (step === this.pageSize)
      return !!this.selectedStixPatternBuilder && !this.disableSaveStixPattern();
    return this.stepCount(step) > 0;
  }

  protected stepStatus(step: number): string {
    if (step === this.pageSize) {
      if (this.isStepDone(step)) return "Ready to save";
    } else if (this.stepCount(step) > 0) {
      return `${this.stepCount(step)} created`;
    }
    return step === this.page ? "In progress" : "Not started";
  }

  protected canGoToStep(step: number): boolean {
    if (step <= this.page) return true;
    return this.STEPS.slice(0, step - 1).every((s) => !this.stepBlocked(s.n));
  }

  protected goToStep(step: number): void {
    if (step === this.page || !this.canGoToStep(step)) return;

    this.builderByPage[this.page] = {
      builder: this.observationExpressionBuilder,
      objectTypes: this.comparisonExpressionObjectTypes,
      editing: this.editingObservation,
    };
    const saved = this.builderByPage[step];
    this.observationExpressionBuilder = saved?.builder ?? null;
    this.comparisonExpressionObjectTypes = saved?.objectTypes ?? [];
    this.editingObservation = saved?.editing ?? null;
    this.observationExpressionError = "";

    this.clickContinue();
    // Nothing to choose between when only one pattern exists
    if (step === this.pageSize && this.patternExpressions.length === 1)
      this.addObservationExpressionToStixPattern(this.patternExpressions[0]);

    this.page = step;
  }

  protected get currentStep(): PatternBuilderStep {
    return this.STEPS[this.page - 1];
  }

  protected get nextStep(): PatternBuilderStep {
    return this.STEPS[this.page];
  }

  /** START / STOP order error; the spec requires STOP to be later than START */
  protected get startStopError(): string {
    const qualifier = this.selectedStixPatternBuilder?.getQualifier;
    if (
      this.selectedStixPatternBuilder?.qualifierForDropdown !== "START" ||
      !qualifier.startDate ||
      !qualifier.endDate
    )
      return "";
    return qualifier.endDate <= qualifier.startDate
      ? "The STOP date must be later than the START date."
      : "";
  }

  protected disableSaveStixPattern(): boolean {
    if (this.selectedStixPatternBuilder) {
      // The date picker sets null when cleared, and a cleared number input gives null
      if (
        this.selectedStixPatternBuilder.qualifierForDropdown === "START" &&
        (!this.selectedStixPatternBuilder.getQualifier.startDate ||
          !this.selectedStixPatternBuilder.getQualifier.endDate ||
          this.startStopError)
      ) {
        return true;
      }
      if (
        this.selectedStixPatternBuilder.qualifierForDropdown === "WITHIN" &&
        this.selectedStixPatternBuilder.getQualifier.seconds == null
      ) {
        return true;
      }
      if (
        this.selectedStixPatternBuilder.qualifierForDropdown === "REPEATS" &&
        this.selectedStixPatternBuilder.getQualifier.times == null
      ) {
        return true;
      }
    }

    if (this.page == this.pageSize && !this.selectedStixPatternBuilder) {
      return true;
    }

    return false;
  }

  private getPropertyNames(): string[] {
    return this.propertyNames;
  }

  protected mapBundleObjToSCOObj(_event: any): void {
    const objectPath = this.objectPaths.find(
      (obj) => obj.type === this.selectedCyberObservableObject.type,
    );
    this.filteredBundleObj = this.bundle.objects.filter((elem) => elem.type === objectPath?.type);

    if (this.stixService.guidedUI) {
      this.guidedCartSCOItems.forEach((elem) => {
        if (elem.type === objectPath?.type) {
          const cleanedElem: any = this.guidedService.cleanItem(elem);
          delete cleanedElem.cartId;
          this.guidedService.cleanObject(cleanedElem);
          this.filteredBundleObj.push(cleanedElem);
        }
      });
    }

    if (this.observedDataObjectSelected) {
      this.filteredBundleObj = this.filteredBundleObj.filter((elem) =>
        this.observedDataObjectsRefs.some((o) => o.id === elem.id),
      );
    }

    this.scoBundleObjectSelected =
      this.filteredBundleObj.length === 1 ? this.filteredBundleObj[0] : null;
    this.comparisonConstant = null;
    this.propertyNames = [];
    this.currPropertyName = "";
    this.updatePropertyNames(objectPath);
  }

  protected set observationQualifierData1(data1: string) {
    this.selectedStixPatternBuilder!.setQualifierData(
      this.selectedStixPatternBuilder!.qualifierForDropdown,
      data1,
      1,
    );
  }

  protected set observationQualifierData2(data2: string) {
    this.selectedStixPatternBuilder!.setQualifierData(
      this.selectedStixPatternBuilder!.qualifierForDropdown,
      data2,
      2,
    );
  }

  protected getComparisonOperator(index: number): string[] {
    if (
      this.comparisonExpressionObjectTypes[index + 1] &&
      this.comparisonExpressionObjectTypes[index] == this.comparisonExpressionObjectTypes[index + 1]
    ) {
      return this.COMPARISON_EXPRESSION_OPERATORS;
    }
    return this.COMPARISON_EXPRESSION_OPERATOR_DIFF;
  }

  private observationExpressionEnabled(): boolean {
    if (!this.observationExpressionBuilder) return false;
    let expArr = this.observationExpressionBuilder.getExpressionArray();
    for (let i = 0; i < expArr.length - 1; i++) {
      let exp = expArr[i];
      if (exp.comparisonOperator == "AND") {
        const comparisonOne = exp.comparisonExpression as ComparisonExpression;
        const comparisonTwo = exp.nextObservation?.comparisonExpression as
          | ComparisonExpression
          | undefined;
        let typeOne = comparisonOne.objectPathValue.substring(
          0,
          comparisonOne.objectPathValue.indexOf(":"),
        );
        let typeTwo = comparisonTwo?.objectPathValue.substring(
          0,
          comparisonTwo?.objectPathValue.indexOf(":"),
        );
        if (typeOne != typeTwo) {
          this.observationExpressionError =
            "All comparison expression operands of an AND observable expression must match the same type of SCO.";
          return false;
        }
      }
    }
    this.observationExpressionError = "";
    return true;
  }

  private populatePropertyNames(): string[] {
    let propertyNames: string[] = [];
    if (this.currObjectPath) {
      const currentObject = COMPONENT_MAP.get(this.currObjectPath.type) as FormModel;
      let questions = currentObject.getQuestions();
      for (let i = 0; i < questions.length; i++) {
        if (
          questions[i].key === "type" ||
          questions[i].key === "id" ||
          questions[i].key === "spec_version" ||
          questions[i].key === "defanged" ||
          questions[i].key.includes("_ref") ||
          (questions[0].value === "email-message" && questions[i].key === "body")
        )
          continue;
        let propertyName = this.buildPropertyNames(questions[i], "")[0];
        if (!propertyNames.includes(propertyName)) {
          propertyNames = propertyNames.concat(propertyName);
        }
      }
    }
    return propertyNames;
  }

  private resetStixPatternBuilder(): void {
    this.page = 1;
    this.pageSize = 4;
    this.selectedStixPatternBuilder = null;
    this.comparisonExpressions = [];
    this.observationExpressions = [];
    this.patternExpressions = [];
    this.observationExpressionBuilder = null;
    this.currObjectPath = null;
    this.comparisonConstant = null;
    this.selectedComparisonOperator = "=";
    this.selectedObservationOperator = "AND";
    this.validationMessage = "";
    this.scoBundleObjectSelected = null;
  }

  protected saveStixPattern(): void {
    this.dialogRef.close({
      pattern: this.selectedStixPatternBuilder!.getDisplayForStixPattern().trim(),
      addedObjects: this.addedObjects,
    });
  }

  private setPropertyNames(): void {
    if (!this.scoBundleObjectSelected) {
      this.propertyNames = this.populatePropertyNames();
      return;
    }

    let propertyNames: string[] = [];

    if (this.currObjectPath) {
      const currentObject = COMPONENT_MAP.get(this.currObjectPath.type) as FormModel;
      let questions = currentObject.getQuestions();
      for (let i = 0; i < questions.length; i++) {
        const bundleKey = questions[i].key === "url_value" ? "value" : questions[i].key;
        if (this.scoBundleObjectSelected[bundleKey] === undefined) continue;

        if (
          questions[i].key === "type" ||
          questions[i].key === "id" ||
          questions[i].key === "spec_version" ||
          questions[i].key === "defanged"
        )
          continue;

        if (questions[0].value === "email-message")
          if (
            questions[i].key === "body" ||
            questions[i].key === "body_multipart" ||
            questions[i].key === "additional_header_fields" ||
            questions[i].key === "raw_email_ref"
          )
            continue;

        if (questions[0].value === "windows-registry-key")
          if (questions[i].key === "values") continue;

        if (questions[0].value === "software") if (questions[i].key === "languages") continue;

        if (questions[0].value !== "email-message" && questions[i].key.includes("_ref")) continue;

        if (questions[0].value === "network-traffic")
          if (
            questions[i].key === "start" ||
            questions[i].key === "end" ||
            questions[i].key === "is_active"
          )
            continue;

        propertyNames = propertyNames.concat(this.buildPropertyNames(questions[i], ""));
      }
    }

    this.propertyNames = propertyNames;
  }

  protected showSetOperator(): boolean {
    if (
      (this.currObjectPath.type === "ipv4-addr" && this.currPropertyName === "value") ||
      (this.currObjectPath.type === "ipv6-addr" && this.currPropertyName === "value") ||
      (this.currObjectPath.type === "network-traffic" &&
        this.currPropertyName === "dst_ref.value") ||
      (this.currObjectPath.type === "network-traffic" &&
        this.currPropertyName === "src_ref.value") ||
      (this.currObjectPath.type === "domain-name" &&
        this.currPropertyName === "resolves_to_refs.value")
    ) {
      return true;
    }

    return false;
  }

  protected typeInBundle(): boolean {
    return this.currObjectPath
      ? this.filteredBundleObj.some((x) => x.type === this.currObjectPath.type)
      : false;
  }

  protected selectComponent(component: any): void {
    this.updateExpressionConstant(null, component);
  }

  protected updateExpressionConstant(event: any, component: any = null): void {
    if (component !== null) {
      this.scoBundleObjectSelected = component;
    }
    this.setPropertyNames();
    let firstPropertyName = this.currPropertyName,
      secondPropertyName = "";
    if (this.currPropertyName?.includes(".")) {
      [firstPropertyName, secondPropertyName] = this.currPropertyName.split(".");
      if (firstPropertyName.includes("[")) firstPropertyName = firstPropertyName.split("[")[0];
    }

    const firstBundleKey = firstPropertyName === "url_value" ? "value" : firstPropertyName;
    if (
      this.scoBundleObjectSelected &&
      this.scoBundleObjectSelected[firstBundleKey] === undefined
    ) {
      this.currPropertyName = this.getPropertyNames()[0];
      firstPropertyName = this.currPropertyName;
      secondPropertyName = "";

      if (this.currPropertyName?.includes(".")) {
        [firstPropertyName, secondPropertyName] = this.currPropertyName.split(".");
        if (firstPropertyName.includes("[")) firstPropertyName = firstPropertyName.split("[")[0];
      }
    }

    // Property names with a dash/full stop are quoted for the pattern; the bundle keys are not
    secondPropertyName = secondPropertyName.replace(/^'(.*)'$/, "$1");

    if (this.scoBundleObjectSelected && firstPropertyName) {
      const resolvedKey = firstPropertyName === "url_value" ? "value" : firstPropertyName;
      if (Array.isArray(this.scoBundleObjectSelected[resolvedKey])) {
        this.comparisonConstant = secondPropertyName
          ? secondPropertyName
          : JSON.stringify(this.scoBundleObjectSelected[resolvedKey]);
        return;
      }
      const currBundleKey = this.currPropertyName === "url_value" ? "value" : this.currPropertyName;
      this.comparisonConstant = secondPropertyName
        ? this.scoBundleObjectSelected[resolvedKey][secondPropertyName]
        : this.scoBundleObjectSelected[currBundleKey];
    }
  }

  private updatePropertyNames(objectPath: any): void {
    this.currObjectPath = objectPath;
    this.setPropertyNames();
    let propertyNames = this.getPropertyNames();
    if (propertyNames.length > 0) {
      this.currPropertyName = propertyNames[0];
      const propBundleKey = propertyNames[0] === "url_value" ? "value" : propertyNames[0];
      // Nothing to prefill when no bundle object is selected (type not in bundle, or several to pick from)
      if (this.scoBundleObjectSelected)
        this.comparisonConstant = this.scoBundleObjectSelected[propBundleKey];
    }
  }
}
