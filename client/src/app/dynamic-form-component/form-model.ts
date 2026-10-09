import { ExternalReference } from "../models/external-reference";
import { GranularMarking } from "../models/granular-marking";
import { Extension } from "../models/extension";
import { StixService } from "../stix-service.service";
import { QuestionBase } from "./question-base";
import { Content } from "../models/content";
import { Window } from "../models/window";

export abstract class FormModel {
  abstract type?: string;
  abstract id?: string;
  abstract extensions?: Extension[];
  abstract getExternalReferences(): ExternalReference[];
  abstract getGranularMarkings(): GranularMarking[];
  abstract getExtensions(): Extension[];
  abstract getContents(): Content[];
  abstract getWindows(): Window[];
  abstract getQuestions(): QuestionBase<any>[];
  abstract hasExternalReferences(): boolean;
  abstract hasGranularMarkings(): boolean;
  abstract hasExtensions(): boolean;
  abstract hasObjectMarkingReferences(): boolean;
  abstract hasContents(): boolean;
  abstract hasWindows(): boolean;
  protected stixService?: StixService;

  isFormValid(questions: QuestionBase<unknown>[], componentData: Record<string, unknown>): boolean {
    if (componentData["type"] === "identity") {
      const contacts = this.stixService?.modalObjectArray ?? [];
      const hasContact = contacts.some(
        (entry) => entry.contact_number || entry.email_address_ref || entry.user_account_ref,
      );
      const hasIdentityFields =
        ["first_name", "middle_name", "last_name", "prefix", "suffix"].some((key) => {
          const value = componentData[key];
          return typeof value === "string"
            ? value.trim().length > 0
            : Array.isArray(value) && !!value[0];
        }) || (this.stixService?.stringArrays.get("websites")?.length ?? 0) > 0;
      if (hasIdentityFields && !hasContact) return false;
    }

    if (componentData["type"] === "marking-definition" && componentData["quick_add"]) return true;

    return questions.every((question) => {
      const key = question.key;
      if (question.validatorFn && key !== "created_by_ref" && key !== "sighting_of_ref") {
        const validationObject = { ...componentData };
        if ("phoneType" in question) validationObject["phoneType"] = question.phoneType;
        if ("emailAddressType" in question)
          validationObject["emailAddressType"] = question.emailAddressType;
        if ("socialMediaType" in question)
          validationObject["socialMediaType"] = question.socialMediaType;
        if (!question.validatorFn(validationObject).valid) return false;
      }
      if (question.required && key !== "object_refs" && key !== "protocols") {
        const value = componentData[key];
        if (
          value === undefined ||
          value === null ||
          value === "" ||
          (Array.isArray(value) && !value.length)
        )
          return false;
      }
      return true;
    });
  }
  abstract populateFromJSON(componentData: any, stixService: StixService): void;
  abstract setExternalReferences(newExternalReferences: ExternalReference[]): void;
  abstract setGranularMarkings(newGranularMarkings: GranularMarking[]): void;
  abstract setExtensions(newExtensions: Extension[]): void;
  abstract setObjectMarkingRefs(newObjectMarkingRefs: string[]): void;
  abstract setContents(newContents: Content[]): void;
  abstract setWindows(newWindows: Window[]): void;
}
