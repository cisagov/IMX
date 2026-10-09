import { Injectable } from "@angular/core";
import { UrlTree, Router } from "@angular/router";
import { AuthService } from "./auth.service";
import { EnvService } from "../env-service/env.service";

@Injectable({
  providedIn: "root",
})
export class AuthGuard {
  constructor(
    private readonly authService: AuthService,
    private readonly router: Router,
    private readonly envService: EnvService,
  ) {}

  canActivate(): Promise<boolean | UrlTree> {
    return new Promise((resolve, reject) => {
      this.envService
        .waitInit()
        .then(async () => {
          if (!this.authService.isAuthenticated) this.router.navigate(["login"]);

          resolve(this.authService.isAuthenticated);
        })
        .catch((err) => {
          console.error(err);
          reject(new Error("EnvService not started properly. Stopping canActivate()"));
        });
    });
  }
}
