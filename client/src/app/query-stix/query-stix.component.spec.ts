import { MOCK_ENV_PROVIDER } from "@app/mockServices";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { QueryStixComponent } from "./query-stix.component";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import { StixService } from "../stix-service.service";
import { FormsModule, ReactiveFormsModule } from "@angular/forms";
import { UiSwitchModule } from "ngx-ui-switch";
import { NgbModule } from "@ng-bootstrap/ng-bootstrap";
import { NoopAnimationsModule } from "@angular/platform-browser/animations";
import { OwlDateTimeModule, OwlNativeDateTimeModule } from "@danielmoncada/angular-datetime-picker";
import { RouterTestingModule } from "@angular/router/testing";
import { MatDialogModule } from "@angular/material/dialog";
import { MockStixService } from "../mockServices";
import { FontAwesomeModule } from "@fortawesome/angular-fontawesome";
import { MessagesComponent } from "./messages/messages.component";
import { provideHttpClient, withInterceptorsFromDi, withXhr } from "@angular/common/http";

describe("QueryStixComponent", () => {
  let component: QueryStixComponent;
  let fixture: ComponentFixture<QueryStixComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [QueryStixComponent, MessagesComponent],
      imports: [
        UiSwitchModule,
        NgbModule,
        NoopAnimationsModule,
        OwlDateTimeModule,
        OwlNativeDateTimeModule,
        RouterTestingModule,
        ReactiveFormsModule,
        MatDialogModule,
        FontAwesomeModule,
        FormsModule,
      ],
      providers: [
        MOCK_ENV_PROVIDER,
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
    fixture = TestBed.createComponent(QueryStixComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it("should create", () => {
    expect(component).toBeTruthy();
  });
});
