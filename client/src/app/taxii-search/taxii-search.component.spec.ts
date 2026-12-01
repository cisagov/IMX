import "@angular/compiler";
import { CUSTOM_ELEMENTS_SCHEMA } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { StixService } from "../stix-service.service";
import { TaxiiService } from "../taxii-service/taxii.service";
import { TaxiiSearchComponent } from "./taxii-search.component";

describe("TaxiiSearchComponent views", () => {
  const collection = { id: "read", title: "Read" };

  let taxiiService: {
    loading: boolean;
    selectedCollectionTitle?: string;
    resetSelections: () => void;
  };
  let fixture: ComponentFixture<TaxiiSearchComponent>;

  /** The tag of whichever child view is rendered. */
  const shownView = (): string | undefined => {
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    return host
      .querySelector("app-taxii-info, app-taxii-query, app-taxii-submissions")
      ?.tagName.toLowerCase();
  };

  beforeEach(async () => {
    taxiiService = { loading: false, selectedCollectionTitle: undefined, resetSelections: vi.fn() };

    await TestBed.configureTestingModule({
      declarations: [TaxiiSearchComponent],
      // The child views are left as unknown elements: only the choice between them is under test.
      schemas: [CUSTOM_ELEMENTS_SCHEMA],
      providers: [
        { provide: TaxiiService, useValue: taxiiService },
        { provide: StixService, useValue: {} },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TaxiiSearchComponent);
  });

  it("starts on the info view, even if a collection is already selected elsewhere", () => {
    taxiiService.selectedCollectionTitle = "Left over from the bundle page";

    expect(shownView()).toBe("app-taxii-info");
  });

  it("opens the query view when a collection is chosen", () => {
    fixture.componentInstance.selectCollection(collection);

    expect(shownView()).toBe("app-taxii-query");
  });

  it("stays on the query view when the selected collection is cleared", () => {
    taxiiService.selectedCollectionTitle = "Read";
    fixture.componentInstance.selectCollection(collection);
    expect(shownView()).toBe("app-taxii-query");

    // What changing the API root does to the shared selection.
    taxiiService.selectedCollectionTitle = undefined;

    expect(shownView()).toBe("app-taxii-query");
  });

  it("returns to the info view only when the query view reports Back", () => {
    fixture.componentInstance.selectCollection(collection);
    expect(shownView()).toBe("app-taxii-query");

    fixture.componentInstance.selectGlobalSearch(false);

    expect(shownView()).toBe("app-taxii-info");
  });

  it("opens the query view for a global search and closes it on Back", () => {
    fixture.componentInstance.selectGlobalSearch(true);
    expect(shownView()).toBe("app-taxii-query");
    expect(fixture.componentInstance.globalSearch).toBe(true);

    fixture.componentInstance.selectGlobalSearch(false);

    expect(shownView()).toBe("app-taxii-info");
    expect(fixture.componentInstance.globalSearch).toBe(false);
  });

  it("opens and closes the submission status view", () => {
    fixture.componentInstance.selectStatus(true);
    expect(shownView()).toBe("app-taxii-submissions");

    fixture.componentInstance.selectStatus(false);

    expect(shownView()).toBe("app-taxii-info");
  });
});
