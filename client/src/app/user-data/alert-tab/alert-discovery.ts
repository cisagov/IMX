import { HttpClient, HttpHeaders } from "@angular/common/http";
import { firstValueFrom } from "rxjs";
import type { PublishRoot, TaxiiCollection } from "../../types/api";
import type { EnvService } from "../../env-service/env.service";
import type { StixService } from "../../stix-service.service";

/** Resolve alert targets using the same authenticated headers for every TAXII request. */
export async function discoverAlertRoots(
  http: HttpClient,
  stix: StixService,
  env: EnvService,
): Promise<PublishRoot[]> {
  const headers = await stix.getCertHeader(
    new HttpHeaders({
      Accept: "application/taxii+json;version=2.1",
    }),
  );
  const url = `${env.getConfigObj("taxiiServer", "url")}taxii/${env.getConfigObj("taxiiServer", "apiVersion")}/taxii2/`;
  const discovery = await firstValueFrom(http.get<{ api_roots?: string[] }>(url, { headers }));
  const roots: PublishRoot[] = [];
  for (const rootUrl of discovery.api_roots ?? []) {
    const [root, response] = await Promise.all([
      firstValueFrom(http.get<{ title: string }>(rootUrl, { headers })),
      firstValueFrom(
        http.get<{ collections: TaxiiCollection[] }>(`${rootUrl}collections/`, { headers }),
      ),
    ]);
    const collections = response.collections.filter((collection) => collection.can_write);
    if (collections.length) {
      const segments = new URL(rootUrl).pathname.split("/").filter(Boolean);
      const apiPath = segments.at(-1) ?? "";
      roots.push({ title: root.title, apiPath, childRoot: apiPath, collections });
    }
  }
  return roots;
}
