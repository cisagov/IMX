import { Injectable } from "@angular/core";
import { EnvService } from "../env-service/env.service";

@Injectable({
  providedIn: "root",
})
export class DeciderServiceService {
  mitreAttackName: string = "mitre-attack";
  mitreAttackUrl: string = "https://attack.mitre.org/techniques/";
  domain: string = "";

  constructor(private envService: EnvService) {}

  getDeciderDomain() {
    let deciderHostArr = this.envService.getConfigObj("decider", "url").split(".");
    let domain = "";
    deciderHostArr.splice(0, 1);

    if (this.envService.getConfigObj("decider", "url").includes("localhost")) domain = "localhost";
    else {
      domain = deciderHostArr.join(".");
      domain = domain.replace("/", "");
      domain = `.${domain}`;
    }

    console.debug(`Decider Domain: ${domain}`);

    return domain;
  }

  async openDeciderTool() {
    const domain = this.getDeciderDomain();
    document.cookie = `imx_attack_patterns=; expires=Thu, 01 Jan 9070 00:00:00 GMT; path=/; domain=${domain}; SameSite=None; Secure`;
    const popup = window.open(this.envService.getConfigObj("decider", "url"), "_blank");
    if (!popup) throw new Error("The Decider window was blocked. Allow popups and try again.");
    popup.focus();
    const cookieValue = await this.getImxDeciderCookie(popup);
    if (cookieValue === null) {
      document.cookie = `imx_attack_patterns=; expires=Thu, 01 Jan 9070 00:00:00 GMT; path=/; domain=${domain}; SameSite=None; Secure`;
      return [];
    }
    const value: unknown = JSON.parse(cookieValue);
    if (
      typeof value !== "object" ||
      value === null ||
      !("cartItems" in value) ||
      !Array.isArray(value.cartItems)
    ) {
      throw new Error("Decider returned an invalid cart");
    }
    const result = value.cartItems.map((item: unknown) => {
      if (
        typeof item !== "object" ||
        item === null ||
        !("index" in item) ||
        typeof item.index !== "string" ||
        !("tacticName" in item) ||
        typeof item.tacticName !== "string"
      ) {
        throw new Error("Decider returned an invalid technique");
      }
      return {
        external_reference: {
          external_id: item.index,
          source_name: this.mitreAttackName,
          url: `${this.mitreAttackUrl}${item.index.replace(".", "/")}`,
        },
        kill_chain_phase: {
          kill_chain_name: this.mitreAttackName,
          phase_name: item.tacticName.toLowerCase().replaceAll(" ", "-"),
        },
      };
    });
    document.cookie = `imx_attack_patterns=; expires=Thu, 01 Jan 9070 00:00:00 GMT; path=/; domain=${domain}; SameSite=None; Secure`;
    return result;
  }

  /** Resolves with the cart JSON Decider writes to the cookie, or null if the popup is closed first. */
  async getImxDeciderCookie(popup: Window): Promise<string | null> {
    return new Promise((resolve) => {
      let interval = setInterval(function () {
        let cookie = document.cookie;

        if (cookie && cookie.indexOf("imx_attack_patterns") !== -1) {
          let splitCookie = cookie.split("=");

          for (let i = 0; i < splitCookie.length; i++) {
            if (splitCookie[i].startsWith(";"))
              splitCookie[i] = splitCookie[i].slice(1, splitCookie[i].length);
            if (splitCookie[i].startsWith(" "))
              splitCookie[i] = splitCookie[i].slice(1, splitCookie[i].length);

            if (splitCookie[i].startsWith("imx_attack_patterns")) {
              if (splitCookie[i + 1].includes("{") && splitCookie[i + 1].includes("}")) {
                resolve(splitCookie[i + 1]);
                clearInterval(interval);
                return;
              }

              break;
            }
          }
        }

        // Checked after the cookie so a cart written just before Decider closes still counts.
        if (popup.closed) {
          clearInterval(interval);
          resolve(null);
        }
      }, 200);
    });
  }
}
