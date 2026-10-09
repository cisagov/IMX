import { Component } from "@angular/core";
import { environment } from "@env/environment";
import { NavbarService } from "./navbar.service";

@Component({
  selector: "sd-navbar",
  templateUrl: "navbar.component.html",
})
export class NavbarComponent {
  siteTitle: string = environment.siteTitle;

  constructor(public nav: NavbarService) {}
}
