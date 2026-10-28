import { Injectable } from "@angular/core";
import { EnvService } from "../env-service/env.service";

@Injectable({
  providedIn: "root",
})
export class AuthService {
  constructor(private readonly envService: EnvService) {}

  get isAuthenticated(): boolean {
    return this.envService.getUsername() !== "" ? true : false;
  }

  isAdmin(): boolean {
    const roles: any[] = this.envService.getUserRoles();
    return roles.includes("imx-admin");
  }
}
