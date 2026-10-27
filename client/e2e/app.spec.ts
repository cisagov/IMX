import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";

test("home exposes navigation while editor-only actions stay hidden", async ({ appPage }) => {
  for (const name of ["Editor", "Search", "My Profile", "Admin"]) {
    await expect(appPage.getByText(name, { exact: true }).first()).toBeVisible();
  }
  for (const name of ["Add Object", "Save Bundle", "Download Bundle", "Publish Bundle"]) {
    await expect(appPage.getByRole("button", { name, exact: true })).toBeHidden();
  }
});

async function addArtifact(appPage: Page) {
  await appPage.getByText("Editor", { exact: true }).first().click();
  await appPage.getByTitle("Add Object").click();
  await appPage.getByText("Cyber Observables", { exact: true }).click();
  await appPage.getByText("Artifact", { exact: true }).click();
  await expect(appPage.locator("#id")).toHaveValue("artifact--");
  await expect(appPage.locator("#type")).toHaveValue("artifact");
  await expect(appPage.locator("#spec_version")).toHaveValue("2.1");
  const url = "https://example.com/downloads/pilot-artifact.dat";
  await appPage.locator("#url").fill(url);
  await appPage.locator("#hashesKey").selectOption("MD5");
  await appPage.locator("#hashesValue").fill("1be2a8e7fc3688008336ae7dd4afe5b3");
  await appPage.locator("#hashes_add").click();
  await appPage.getByRole("button", { name: "Add to Bundle", exact: true }).click();
  await appPage.locator("#expand-objects").click();
  await expect(appPage.locator("span", { hasText: url }).last()).toBeVisible();
}

async function closeLastAccess(appPage: Page) {
  const toast_message = appPage.getByRole("button").filter({ hasText: "Close" });
  //If status toast message appears, dismiss it
  if (await toast_message.isVisible()) {
    await toast_message.click();
  }
}

test("adds an artifact with a URL and hash to the local bundle", async ({ appPage }) => {
  await closeLastAccess(appPage);
  await addArtifact(appPage);
});

test("publishes through the selected TAXII root and polls pending status to completion", async ({
  appPage,
}) => {
  await closeLastAccess(appPage);
  await addArtifact(appPage);
  await appPage.locator("#open-publish-btn").click();
  await appPage.getByPlaceholder("Enter a name for your bundle.").fill("Browser publication");
  await appPage.locator("#taxii-api-root").locator("..").getByRole("button").first().click();
  await appPage.getByRole("button", { name: "Test root", exact: true }).click();
  await appPage.locator("#taxii-collection-id").locator("..").getByRole("button").first().click();
  await appPage.getByRole("button", { name: "Test collection", exact: true }).click();
  await appPage.getByRole("button", { name: "Next", exact: true }).click();

  //TODO
  const published = appPage.waitForRequest(
    (request) => new URL(request.url()).pathname === "/api/taxii/publish",
  );
  //TODO
  const completed = appPage.waitForResponse(
    (response) => new URL(response.url()).pathname === "/api/taxii/status",
  );
  await appPage.getByRole("button", { name: "Publish", exact: true }).click();
  const payload = (await published).postDataJSON();
  expect(payload).toMatchObject({
    target: "default",
    root_url: "https://taxii.example/test-root/",
    col_id: "test-collection",
    doc_name: "Browser publication",
  });
  expect(payload.bundle.objects).toEqual(
    expect.arrayContaining([expect.objectContaining({ type: "artifact" })]),
  );
  expect(new URL((await completed).url()).searchParams.get("poll")).toBe("true");
  await appPage.getByText("Click to Show Details", { exact: true }).last().click();
  const details = appPage.locator("pre.toast-code-previewer").filter({ hasText: "complete" });
  await expect(details).toBeVisible();
  expect(JSON.parse(await details.innerText())).toMatchObject({
    status: "complete",
    pending_count: 0,
    success_count: payload.bundle.objects.length,
  });
});
