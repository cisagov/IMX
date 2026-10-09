import { MOCK_ENV_PROVIDER } from "@app/mockServices";
import { ComponentFixture, TestBed } from "@angular/core/testing";

import { AdminRwComponent } from "./admin-rw.component";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import { NgbActiveModal } from "@ng-bootstrap/ng-bootstrap";
import { StixService } from "@app/stix-service.service";
import { MockStixService } from "@app/mockServices";
import { FontAwesomeModule } from "@fortawesome/angular-fontawesome";
import { FormsModule } from "@angular/forms";
import { provideHttpClient, withInterceptorsFromDi, withXhr } from "@angular/common/http";

describe("AdminRwComponent", () => {
  let component: AdminRwComponent;
  let fixture: ComponentFixture<AdminRwComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [AdminRwComponent],
      imports: [FontAwesomeModule, FormsModule],
      providers: [
        MOCK_ENV_PROVIDER,
        NgbActiveModal,
        {
          provide: StixService,
          useClass: MockStixService,
        },
        provideHttpClient(withXhr(), withInterceptorsFromDi()),
        provideHttpClientTesting(),
      ],
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(AdminRwComponent);
    component = fixture.componentInstance;
    component.rw = {
      cId: "Test",
      readers: [],
      writers: [],
    };
    component.newRW = true;
    component.collectionTitle = "Test";
    component.collectionsForAllApiRoots = [];
    component.collectionsExisting = [];
    fixture.detectChanges();
  });

  it("should create", () => {
    expect(component).toBeTruthy();
  });
});
