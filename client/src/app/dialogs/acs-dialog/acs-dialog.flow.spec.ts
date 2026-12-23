import { ComponentFixture, TestBed } from "@angular/core/testing";
import { FormsModule } from "@angular/forms";
import { MatAutocompleteModule } from "@angular/material/autocomplete";
import { FontAwesomeModule } from "@fortawesome/angular-fontawesome";
import { NgbActiveModal } from "@ng-bootstrap/ng-bootstrap";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AcsDialogComponent, type AcsDialogFlow } from "./acs-dialog.component";
import { EnvService } from "../../env-service/env.service";
import { ACS_EXTENSION_ID, AcsEditor } from "../../shared/acs/acs-editor";
import { StixService } from "../../stix-service.service";

describe("ACS dialog run for another dialog's flow", () => {
  let fixture: ComponentFixture<AcsDialogComponent>;
  let activeModal: { close: ReturnType<typeof vi.fn>; dismiss: ReturnType<typeof vi.fn> };
  let stixService: { addComponent: ReturnType<typeof vi.fn>; getTlpOptions: () => never[] };

  const button = (id: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(`#${id}`);

  function flowFor(editor: AcsEditor, busy = false): AcsDialogFlow {
    return {
      editor,
      view: { configureOption: false, showAccessPriv: false, showFurtherSharing: false },
      applyLabel: "Add To Bundle",
      apply: vi.fn(),
      skip: vi.fn(),
      isBusy: () => busy,
    };
  }

  function amberEditor(): AcsEditor {
    const editor = new AcsEditor();
    editor.config.destination = "Federal, Public (TLP:AMBER)";
    editor.updateDestination();
    return editor;
  }

  beforeEach(async () => {
    localStorage.clear();
    activeModal = { close: vi.fn(), dismiss: vi.fn() };
    stixService = { addComponent: vi.fn(), getTlpOptions: () => [] };
    await TestBed.configureTestingModule({
      declarations: [AcsDialogComponent],
      imports: [FormsModule, MatAutocompleteModule, FontAwesomeModule],
      providers: [
        { provide: NgbActiveModal, useValue: activeModal },
        { provide: StixService, useValue: stixService },
        { provide: EnvService, useValue: { getConfigObj: () => "identity--default" } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(AcsDialogComponent);
  });

  it("shows the caller's form untouched, ignoring the marking saved for the bundle", async () => {
    const saved = new AcsEditor();
    saved.config.destination = "Federal, CISCP (TLP:GREEN)";
    saved.updateDestination();
    localStorage.setItem("user-acs", JSON.stringify(saved.buildMarking("identity--author")));

    const editor = amberEditor();
    const before = structuredClone(editor.config);
    fixture.componentInstance.flow = flowFor(editor);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.componentInstance["acs"]).toBe(editor);
    expect(editor.config).toEqual(before);
    const destination = (fixture.nativeElement as HTMLElement).querySelector<HTMLSelectElement>(
      "#destination",
    );
    expect(destination?.value).toBe("Federal, Public (TLP:AMBER)");
  });

  it("offers Skip and the caller's own action, and leaves both to the caller", () => {
    const flow = flowFor(amberEditor());
    fixture.componentInstance.flow = flow;
    fixture.detectChanges();

    expect(button("skip")?.textContent?.trim()).toBe("Skip");
    expect(button("apply")?.textContent?.trim()).toBe("Add To Bundle");
    expect(button("apply")?.disabled).toBe(false);

    button("skip")?.click();
    button("apply")?.click();

    expect(flow.skip).toHaveBeenCalledOnce();
    expect(flow.apply).toHaveBeenCalledOnce();
    // Nothing is generated, applied to the bundle, or closed on the caller's behalf
    expect(stixService.addComponent).not.toHaveBeenCalled();
    expect(localStorage.getItem("user-acs")).toBeNull();
    expect(localStorage.getItem("acs-type")).toBeNull();
    expect(activeModal.close).not.toHaveBeenCalled();
    expect(activeModal.dismiss).not.toHaveBeenCalled();
  });

  it("blocks the caller's action while the form is invalid or the caller is busy", () => {
    const editor = amberEditor();
    editor.selectedFormalDeterminations = [];
    editor.validate();
    fixture.componentInstance.flow = flowFor(editor);
    fixture.detectChanges();
    expect(button("apply")?.disabled).toBe(true);
    expect(button("skip")?.disabled).toBe(false);

    fixture = TestBed.createComponent(AcsDialogComponent);
    fixture.componentInstance.flow = flowFor(amberEditor(), true);
    fixture.detectChanges();
    expect(button("apply")?.disabled).toBe(true);
    expect(button("apply")?.querySelector(".spinner-grow")).not.toBeNull();
    expect(button("skip")?.querySelector(".spinner-grow")).not.toBeNull();
    expect(button("skip")?.disabled).toBe(false);
  });

  it("expands what the caller last left expanded, and tells the caller what changes", () => {
    const flow = flowFor(amberEditor());
    flow.view.configureOption = true;
    fixture.componentInstance.flow = flow;
    fixture.detectChanges();

    expect(button("expand")?.textContent?.trim()).toBe("Collapse");
    button("expand")?.click();
    expect(flow.view.configureOption).toBe(false);

    fixture.componentInstance["expandAccessPrivilege"]();
    fixture.componentInstance["expandFurtherSharing"]();
    expect(flow.view).toEqual({
      configureOption: false,
      showAccessPriv: true,
      showFurtherSharing: true,
    });
  });

  it("dismisses when closed, so the caller can tell it from a choice", () => {
    fixture.componentInstance.flow = flowFor(amberEditor());
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(".btn-close")?.click();

    expect(activeModal.dismiss).toHaveBeenCalledOnce();
    expect(activeModal.close).not.toHaveBeenCalled();
  });

  it("keeps the bundle editor's own Apply and close when no flow is given", () => {
    fixture.detectChanges();

    expect(button("skip")).toBeNull();
    expect(button("apply")?.textContent?.trim()).toBe("Apply");
    expect(button("expand")?.textContent?.trim()).toBe("Expand");
    // The bundle editor starts from its own form and aligns it with the destination
    expect(fixture.componentInstance["acs"].config.destination).toBe("Federal");
    expect(
      fixture.componentInstance["acs"].buildMarking("identity--x").extensions[ACS_EXTENSION_ID]
        ?.access_privilege?.[0]?.privilege_action,
    ).toBe("ANONYMOUSACCESS");

    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(".btn-close")?.click();
    expect(activeModal.close).toHaveBeenCalledWith({ acs: null, tlp: null });
    expect(activeModal.dismiss).not.toHaveBeenCalled();
  });
});
