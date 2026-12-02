import { Component, Input, ChangeDetectionStrategy } from "@angular/core";
import { StixService } from "@app/stix-service.service";
import {
  faBan,
  faFileImport,
  faPlus,
  faArrowLeft,
  faArrowRight,
  faTrash,
} from "@fortawesome/free-solid-svg-icons";
import { v4 as uuid } from "uuid";
import { NgbActiveModal } from "@ng-bootstrap/ng-bootstrap";
import { ExternalReference } from "@app/models/external-reference";
import { GranularMarking } from "@app/models/granular-marking";
import { Extension } from "@app/models/extension";
import { LANGUAGES } from "@app/models/languages";
import { EnvService } from "@app/env-service/env.service";

interface Note {
  type?: string;
  id?: string;
  spec_version?: string;
  created?: string;
  modified?: string;
  created_by_ref?: string;
  revoked?: boolean;
  labels?: string[];
  confidence?: number;
  lang?: string;
  external_references?: ExternalReference[];
  object_marking_refs?: string[];
  granular_markings?: GranularMarking[];
  extensions?: Extension[];
  abstract?: string;
  content?: string;
  authors?: string[];
  object_refs?: string[];
}

@Component({
  selector: "app-note-dialog-component",
  templateUrl: "./note-dialog-component.component.html",
  styleUrl: "./note-dialog-component.component.css",
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class NoteDialogComponent {
  @Input() public type: string = "";
  @Input() public notes = new Map<string, Note>();
  @Input() public new_notes = new Map<string, Note>();
  @Input() public deletable_notes = new Set<string>();
  @Input() public objectId: string = "";

  protected readonly faBan = faBan;
  protected readonly faAddToBundle = faFileImport;
  protected readonly faPlus = faPlus;
  protected readonly faArrowLeft = faArrowLeft;
  protected readonly faArrowRight = faArrowRight;
  protected readonly faTrash = faTrash;

  protected pageNum = 1;
  protected valid = false;

  protected selectedNote: string = "";
  protected readonly lang_options = LANGUAGES;
  protected readonly ids: any[] = [
    {
      id: this.envService.getConfigObj("default_identity", "id"),
      name: this.envService.getConfigObj("default_identity", "name"),
    },
  ];
  protected authors: string = "";
  protected object_refs: string = "";
  private object_ref_list: string[] = [];

  protected get filteredObjectRefList(): string[] {
    const term = (this.object_refs ?? "").toLowerCase();
    return this.object_ref_list.filter((id) => id.toLowerCase().includes(term));
  }

  protected errors: Record<keyof Note, string> = {
    type: "",
    id: "",
    spec_version: "",
    created: "",
    modified: "",
    created_by_ref: "",
    revoked: "",
    labels: "",
    confidence: "",
    lang: "",
    external_references: "",
    object_marking_refs: "",
    granular_markings: "",
    extensions: "",
    abstract: "",
    content: "",
    authors: "",
    object_refs: "",
  };

  protected note: Note = {};

  constructor(
    private readonly activeModal: NgbActiveModal,
    private readonly stixService: StixService,
    private readonly envService: EnvService,
  ) {}

  public ngOnInit(): void {
    this.object_ref_list = this.stixService.bundle.objects.map((elem) => elem.id);
    if (this.notes.size === 0 && this.new_notes.size === 0) {
      this.createNewNote();
    }
  }

  protected shortenContent(content: string): string {
    if (content.length > 20) return content.slice(0, 20) + "...";
    else return content;
  }

  protected selectNote(id: string): void {
    this.selectedNote = id;
  }

  protected createNewNote(): void {
    let date = new Date().toISOString();
    this.note.type = "note";
    this.note.id = `note--${uuid()}`;
    this.note.spec_version = "2.1";
    this.note.created = date;
    this.note.modified = date;
    this.note.object_refs = this.objectId ? [this.objectId] : [];
    this.errors.content = "Content must be filled";
    this.pageNum = 2;
  }

  protected goPrevious(): void {
    this.note = {};
    this.selectedNote = "";
    this.errors = {
      type: "",
      id: "",
      spec_version: "",
      created: "",
      modified: "",
      created_by_ref: "",
      revoked: "",
      labels: "",
      confidence: "",
      lang: "",
      external_references: "",
      object_marking_refs: "",
      granular_markings: "",
      extensions: "",
      abstract: "",
      content: "",
      authors: "",
      object_refs: "",
    };
    this.pageNum = 1;
  }

  protected goNext(): void {
    if (this.notes.has(this.selectedNote)) {
      this.note = JSON.parse(JSON.stringify(this.notes.get(this.selectedNote)));
    } else if (this.new_notes.has(this.selectedNote)) {
      this.note = JSON.parse(JSON.stringify(this.new_notes.get(this.selectedNote)));
    }
    if (!this.note.object_refs) this.note.object_refs = [];

    if (!this.note.object_refs.includes(this.objectId) && this.objectId)
      this.note.object_refs.push(this.objectId);

    this.pageNum = 2;
  }

  protected addString(prop: "authors" | "object_refs"): void {
    if (!this[prop]) return;

    if (!this.note[prop]) this.note[prop] = [];

    if (!this.note[prop].includes(this[prop])) this.note[prop].push(this[prop]);

    this[prop] = "";
  }

  protected deleteString(prop: "authors" | "object_refs", str: string): void {
    this.note[prop] = (this.note[prop] ?? []).filter((elem) => elem !== str);

    if (this.note[prop].length === 0) delete this.note[prop];
  }

  protected addNote(): void {
    if (!this.note.id) return;
    for (const key of Object.keys(this.note) as (keyof Note)[]) {
      if (
        this.note[key] === undefined ||
        this.note[key] === null ||
        (this.note[key] == "" && typeof this.note[key] !== "number") ||
        (Array.isArray(this.note[key]) && this.note[key].length === 0) ||
        JSON.stringify(this.note[key]) == "{}"
      )
        delete this.note[key];
    }

    if (this.notes.has(this.note.id)) {
      this.notes.delete(this.note.id);
    } else {
      this.deletable_notes.add(this.note.id);
    }

    this.new_notes.set(this.note.id, this.note);
    this.close();
  }

  protected deleteNote(id: string): void {
    this.new_notes.delete(id);
    this.deletable_notes.delete(id);
  }

  protected isValid(): void {
    let valid = true;

    if (!this.note.content) {
      this.errors.content = "Content must be filled";
      valid = false;
    } else {
      this.errors.content = "";
    }

    if (
      this.note.confidence !== undefined &&
      this.note.confidence !== null &&
      !/^(?:100|[1-9]?[0-9])$/.test(String(this.note.confidence))
    ) {
      this.errors.confidence = "Confidence must be an integer between 0 and 100";
      valid = false;
    } else {
      this.errors.confidence = "";
    }

    this.valid = valid;
  }

  protected blockNonDigit(event: KeyboardEvent): void {
    if (event.key.length === 1 && !/[0-9]/.test(event.key) && !event.ctrlKey && !event.metaKey)
      event.preventDefault();
  }

  protected close(): void {
    this.activeModal.close();
  }
}
