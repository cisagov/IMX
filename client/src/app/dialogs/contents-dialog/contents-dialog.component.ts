import type { JsonObject, JsonValue } from "../../types/domain";
import { Component, OnInit, OnDestroy, Input, ChangeDetectionStrategy } from "@angular/core";
import { UntypedFormControl, UntypedFormGroup } from "@angular/forms";
import { Subscription } from "rxjs";
import { FormModel } from "../../dynamic-form-component/form-model";
import { QuestionBase } from "../../dynamic-form-component/question-base";
import { ObjectQuestion } from "../../dynamic-form-component/question-types/question-object";
import { COMPONENT_MAP } from "../../models/component-map";
import { Content } from "../../models/content";
import { LANGUAGES } from "../../models/languages";
import { StixService } from "../../stix-service.service";
import { faTrash, faPlus, faBan, faCheck, faEdit } from "@fortawesome/free-solid-svg-icons";
import { NgbActiveModal } from "@ng-bootstrap/ng-bootstrap";

@Component({
  selector: "app-contents-dialog",
  templateUrl: "./contents-dialog.component.html",
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class ContentsDialogComponent implements OnInit, OnDestroy {
  @Input() public inputContent = new Content();
  @Input() public form = new UntypedFormGroup({});
  @Input() public refOptions: { id: string; label: string }[] = [];

  private readonly component: unknown;
  private readonly componentMap = COMPONENT_MAP;
  private readonly contents: JsonObject = {};
  private readonly contentType: string = "";
  private readonly contentValue: string = "";
  protected currentContent = new Content();
  private currentObjectRef = "";
  protected dictItems: JsonObject = {};
  protected dictKey: string = "";
  protected dictValue: string = "";
  private readonly errorMessage: string = "";
  protected readonly isAddingContents: boolean = true;
  protected isParsingSuccessful: boolean = true;

  protected readonly faTrash = faTrash;
  protected readonly faPlus = faPlus;
  protected readonly faBan = faBan;
  protected readonly faCheck = faCheck;
  protected readonly faEdit = faEdit;

  protected fieldNameOptions: QuestionBase<any>[] = [];
  private readonly lang: string = "";
  protected readonly langOptions = LANGUAGES;
  protected listItems: JsonValue[] = [];
  protected listItemValue: JsonValue = "";
  private readonly newContents: Content[] = [];
  private readonly newaddButton: string = "";
  private pristineObjectRefId = "";
  private readonly questionLabels: string[] = [];
  private subscription = new Subscription();
  private editIndex: number | null = null;
  protected editList = false;

  constructor(
    private readonly stixService: StixService,
    private readonly activeModal: NgbActiveModal,
  ) {}

  public ngOnInit(): void {
    this.subscription = this.stixService.getData().subscribe((data) => {
      if (data.data) this.currentContent = data.data;

      if (!this.currentContent) this.currentContent = new Content();

      this.editIndex = data.index;
    });

    this.buildFieldNameDropdown();
    this.currentContent.fieldName = "";
    this.currentContent.contentType = "";
  }

  protected addNewContent(): void {
    this.setCurrentLanguage();
    if (this.stixService.contents.length === 0) {
      this.stixService.contents.push(this.currentContent);
    } else {
      this.stixService.contents.forEach((content, i) => {
        if (content.lang === this.currentContent.lang) this.stixService.contents.splice(i, 1);
      });
      this.stixService.contents.push(this.currentContent);
    }

    this.currentContent = new Content();
    this.currentContent.contentType = "text";
    this.activeModal.dismiss("Cross click");
  }

  private setCurrentLanguage(): void {
    let langSet = new Set();
    for (let field in this.currentContent.fields) {
      let lang = field.split("] ")[0].replace("[", "").trim();
      langSet.add(lang);
    }
    this.currentContent.lang = [...langSet].join(", ");
  }

  protected addField(): void {
    if (this.currentContent.contentType === "list")
      this.currentContent.contentValue = this.listItems;
    else if (this.currentContent.contentType === "dict")
      this.currentContent.contentValue = this.dictItems;

    // Clear Dict & List
    this.dictItems = {};
    this.listItems = [];

    if (this.currentContent.contentType === "date")
      this.currentContent.contentValue = this.currentContent.contentValue + "";

    this.currentContent.fields[`[${this.currentContent.lang}] ` + this.currentContent.fieldName] =
      this.currentContent.contentValue;
    this.currentContent.contentValue = "";
  }

  private addOrCancel(): void {
    if (this.isAddingContents) this.buildFieldNameDropdown();
  }

  private buildFieldNameDropdown(): void {
    try {
      let objectRefId = this.form.getRawValue().object_ref;
      objectRefId = objectRefId.substr(0, objectRefId.indexOf("--"));

      let currentFormModel = this.componentMap.get(`${objectRefId}`) as FormModel;
      if (currentFormModel) {
        console.debug(`Found object indicator from object ref ID: ${objectRefId}`);

        const selectedObjRef = this.stixService.bundle.objects.find(
          (obj) => obj.id === this.form.getRawValue().object_ref,
        );
        const existingProperties = Object.keys(selectedObjRef);
        this.fieldNameOptions = currentFormModel
          .getQuestions()
          .filter((prop) => existingProperties.includes(prop.key));
      }

      // Need to clear previous contents if ID changes
      if (this.pristineObjectRefId && this.pristineObjectRefId !== objectRefId)
        this.stixService.contents = [];

      this.pristineObjectRefId = objectRefId;
      this.isParsingSuccessful = true;
    } catch (e) {
      console.error(e);
      this.isParsingSuccessful = false;
    }
  }

  private deleteContent(deleteContent: Content): void {
    this.stixService.contents = this.stixService.contents.filter(
      (content) => content !== deleteContent,
    );
  }

  protected getFieldKeys(): string[] {
    return Object.keys(this.currentContent.fields);
  }

  protected getKeys(obj: object): string[] {
    return Object.keys(obj);
  }

  protected addDictItem(): void {
    this.dictItems[this.dictKey] = this.dictValue;
    this.dictKey = "";
    this.dictValue = "";
  }

  protected addToList(): void {
    this.listItems.push(this.listItemValue);
    this.listItemValue = "";
  }

  protected updateList(): void {
    if (this.editIndex !== null) this.listItems[this.editIndex] = this.listItemValue;
    this.listItemValue = "";
    this.editList = false;
  }

  protected editListItem(val: number): void {
    this.listItemValue = this.listItems[val];
    this.editIndex = val;
    this.editList = true;
    document.getElementById("contentValue")?.focus();
  }

  protected editDictItem(key: string, val: JsonValue): void {
    this.dictKey = key;
    this.dictValue = String(val);
    document.getElementById("contentValue")?.focus();
  }

  protected removeItem(val: number | string): void {
    if (this.currentContent.contentType === "list" && typeof val === "number")
      this.listItems.splice(val, 1);
    else if (this.currentContent.contentType === "dict") delete this.dictItems[val];
  }

  protected isAddFieldDisabled(): boolean {
    if (
      !this.currentContent.fieldName ||
      !this.currentContent.lang ||
      this.currentContent.lang.includes(", ") ||
      this.currentContent.fieldName === "none" ||
      !this.currentContent.contentType
    )
      return true;

    switch (this.currentContent.contentType) {
      case "text":
      case "number":
      case "date":
        return !this.currentContent.contentValue;
      case "list":
        return this.listItems.length < 1;
      case "dict":
        return this.getKeys(this.dictItems).length < 1;
      default: {
        // Shouldn't be here ever
        console.warn(`Content Type '${this.currentContent.contentType}' was not found`);
        return false;
      }
    }
  }

  protected displayField(field: JsonValue): string {
    let displayString = "";

    if (field instanceof Array) {
      for (let i = 0; i < field.length; i++) {
        const element = field[i];
        displayString += `${element}, `;
      }
      displayString = `[ ${displayString.slice(0, -2)} ]`;
    } else if (field instanceof Object) {
      for (const key in field) {
        displayString += `${key}: ${field[key]}, `;
      }
      displayString = `{ ${displayString.slice(0, -2)} }`;
    } else displayString = `${field ?? ""}`;

    return displayString;
  }

  protected isLangDisabled(): boolean {
    return Object.keys(this.currentContent.fields).length > 0;
  }

  protected editField(field: string): void {
    this.currentContent.lang = field.substring(1, field.indexOf("]"));
    this.currentContent.fieldName = field.substring(field.indexOf("]") + 2);

    let propValue = this.currentContent.fields[field];
    if (propValue instanceof Array) {
      this.currentContent.contentType = "list";
      this.listItems = propValue;
    } else if (propValue instanceof Object) {
      this.currentContent.contentType = "dict";
      this.dictItems = propValue;
    } else {
      this.currentContent.contentType = "text";
      this.currentContent.contentValue = this.displayField(this.currentContent.fields[field]);
    }
    document.getElementById("contentValue")?.focus();
  }

  protected removeField(field: string): void {
    delete this.currentContent.fields[field];
  }

  protected isAddDisabled(): boolean {
    const objectRef = this.form.getRawValue().object_ref;
    if (objectRef !== this.currentObjectRef) {
      this.currentObjectRef = objectRef;
      this.buildFieldNameDropdown();
    }

    return !ObjectQuestion.validatorFn(this.form.getRawValue()).valid;
  }

  protected get objectRefControl(): UntypedFormControl {
    return this.form.controls["object_ref"] as UntypedFormControl;
  }

  protected get filteredRefOptions(): { id: string; label: string }[] {
    const search = (this.objectRefControl.value || "").toLowerCase().trim();
    return this.refOptions.filter((opt) => opt.label.toLowerCase().includes(search));
  }

  protected get objectRefError(): string {
    if (!this.objectRefControl.value) return "";
    return ObjectQuestion.validatorFn(this.form.getRawValue()).errorMessage ?? "";
  }

  private getContentsDisplay(content: Content): JsonObject {
    return JSON.parse(`{ ${content.toString()} }`);
  }

  protected closeModal(): void {
    this.setCurrentLanguage();
    this.activeModal.dismiss("Cross click");
  }

  public ngOnDestroy(): void {
    if (this.subscription) {
      this.subscription.unsubscribe();
    }
  }
}
