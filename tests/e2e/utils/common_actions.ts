import { Page, expect } from "@playwright/test";

export async function publish_bundle(page: Page, object_count: number) {
  // Publish the object
  await page.locator("#open-publish-btn").click();
  const report_name = Math.random().toString(36).substring(2, 12);
  await page.getByPlaceholder("Enter a name for your bundle.").fill(report_name);

  await page
    .locator('//div//span[contains(text(), "API Roots")]//..//div//button[@id="sortMenu"]')
    .click();
  await page.locator('//button[contains(text(), " test-root ")]').click();

  await page
    .locator('//div//span[contains(text(), "Collections")]//..//div//button[@id="sortMenu"]')
    .click();
  await page.getByRole("button", { name: "test", exact: true }).click();

  await page.getByRole("button", { name: "Next", includeHidden: true }).click();

  await page.getByRole("button", { name: "Publish", includeHidden: true }).click();

  await page.getByText("Click to Show Details").click();
  const publish_details = await page.locator("pre").innerText();
  const json_obj = await JSON.parse(publish_details);
  var publish_pending = true;

  while (publish_pending == true) {
    if (json_obj["pending_count"] == 0) {
      publish_pending = false;
      await expect(json_obj["total_count"]).toEqual(object_count);
      await expect(json_obj["total_count"]).toEqual(json_obj["success_count"]);
    } else {
      await page.waitForTimeout(1000);
    }
  }
  await page.locator('//div[@class="toast-header"]//..//button[contains(text(), "Close")]').click();
  await page.getByRole("button", { name: "Cancel", includeHidden: true }).click();
}

export async function save_bundle(page: Page, bundle_name: string) {
  await page.getByRole("link", { name: "Editor" }).click();

  //Save bundle
  await page.locator("#open-save-btn").click();
  await page.locator('[name="saveText"]').fill(bundle_name);
  await page.getByRole("button").filter({ hasText: "Save" }).click();

  //Verify Save was successful
  await expect(page.getByText("Bundle Saved")).toBeVisible();
  await page.getByRole("button").filter({ hasText: "Close" }).click();
}

export async function verify_saved_bundle(page: Page, bundle_name: string) {
  //Navigate to Home Page and find the saved bundle
  await page
    .getByRole("link")
    .and(page.locator('[href*="/home"]'))
    .filter({ hasText: "DEVELOPMENT" })
    .click();

  //Find the bundle in the Saved Bundles section
  const locator_path =
    '//div[contains(text(), "Saved Bundles")]//..//..//following-sibling::table//td[contains(text(), "' +
    bundle_name +
    '")]';
  await expect(page.locator(locator_path)).toBeVisible();
  await expect(
    page.locator(locator_path + '//following-sibling::td/span[contains(text(), "Edit")]'),
  ).toBeVisible();
  await expect(
    page.locator(locator_path + '//following-sibling::td/span[contains(text(), "Download")]'),
  ).toBeVisible();
  await expect(
    page.locator(locator_path + '//following-sibling::td/span[contains(text(), "Preview")]'),
  ).toBeVisible();
}

export async function delete_saved_bundle(page: Page, bundle_name: string) {
  //Navigate to My Profile page and find the saved bundle
  await page
    .getByRole("link")
    .and(page.locator('[href*="/my-profile"]'))
    .filter({ hasText: "My Profile" })
    .click();

  //Select Saved Bundles
  await page.locator("div").and(page.getByTitle("Saved Bundle")).click();

  const bundle_path = '//td//div/span[contains(text(), "' + bundle_name + '")]';
  await expect(page.locator(bundle_path)).toBeVisible();

  await page
    .locator(bundle_path + "//..//..//following-sibling::td//button")
    .and(page.getByTitle("Click to delete the bundle"))
    .click();
  await page
    .getByRole("button")
    .and(page.locator('//button[contains(text(), "Delete Bundle")]'))
    .click();
  //Wait for page to reload
  await page.waitForTimeout(2000);
  await expect(page.locator(bundle_path)).toHaveCount(0);
}

export async function reset_bundle(page: Page) {
  await page.getByRole("link", { name: "Editor" }).click();

  //Reset the bundle
  await page.locator("#open-reset-btn").click();
  await expect(page.locator("//h4[@class='modal-title']//span")).toContainText(
    "Reset STIX Objects",
  );
  await page.getByRole("button").filter({ hasText: "Discard Bundle" }).click();
  await expect(page.locator('//span[contains(text(), "Unnamed Report")]')).toBeVisible();
  (await page.locator('//div[@class="row"]').count()) == 5;
}

export async function upload_bundle(page: Page) {
  await page.getByRole("link", { name: "Editor" }).click();

  //Upload an existing bundle
  await page.setInputFiles(
    'input[type="file"]',
    "/Users/sjupudi/Automation/imx/pattern_testing.json",
  );
  await expect(page.locator("//h4[@class='modal-title']//span")).toContainText(
    "Import STIX Objects",
  );
  await page.locator("button", { hasText: "Merge into Bundle" }).click();
}

export async function objects_not_present(page: Page) {
  const elem = page.locator('input[name="select-all"]');
  try {
    await elem.waitFor({ state: "visible", timeout: 3000 });
    return true;
  } catch (error) {
    return false;
  }
}
export async function delete_published_objects(page: Page) {
  await page.getByRole("link", { name: "Search" }).click();
  await page.waitForTimeout(5000);
  await page
    .locator(
      '//div//span[@class="imx-card-title"]//..//following-sibling::div//span[@class="imx-item-primary"]',
    )
    .getByText("test-root", { exact: true })
    .click();
  await page
    .locator(
      '//div//span[@class="imx-card-title" and contains(text(), "Collections")]//..//following-sibling::div//span[contains(text(), "test")]',
    )
    .first()
    .click();
  await page.getByRole("button", { name: "Search" }).click();

  var present = false;

  while (!present) {
    await page.locator('input[name="select-all"]').click();
    await page.getByRole("button").filter({ hasText: "Delete" }).click();
    await page.getByRole("button", { name: "Search" }).click();
    present = await objects_not_present(page);
  }
}

export async function add_tlp(page: Page, tlp_option: string) {
  await page.getByTitle("TLP").click();
  await page.getByTitle("Add TLP").click();

  if (tlp_option == "clear") {
    await page.getByText("TLP:CLEAR").click();
  } else if (tlp_option == "green") {
    await page.getByText("TLP:GREEN").click();
  } else if (tlp_option == "amber") {
    await page.getByText("TLP:AMBER").click();
  } else if (tlp_option == "amber_strict") {
    await page.getByText("TLP:AMBER+STRICT").click();
  } else if (tlp_option == "red") {
    await page.getByText("TLP:RED").click();
  } else {
    console.log("Unknown TLP option");
    return false;
  }
  await page.getByRole("button").filter({ hasText: "Confirm" }).click();
  return true;
}

export async function add_acs_marking(
  page: Page,
  marking_destination: string,
  marking_classification: string,
) {
  await page.getByTitle("ACS").click();
  await expect(page.locator("//div[@class='modal-header']/h4")).toContainText("ACS Information");
  const destination_dropdown = page.locator("//select[@name='destination']");
  destination_dropdown.selectOption(marking_destination);
  const classification_dropdown = page.locator("//select[@name='classification']");
  classification_dropdown.selectOption(marking_classification);

  await page.getByRole("button", { name: "Apply", exact: true }).click();
}

export async function verify_analyst1(page: Page, search_term: string) {
  await page.getByTitle("Analyst1").click();
  await expect(page.locator("//div[contains(text(), 'Search Evidence Packages')]"));

  page
    .locator('//div[contains(text(), "Search Evidence Packages")]//following-sibling::div/input')
    .fill(search_term);
  await page.getByRole("button").filter({ hasText: "Search" });
  await expect(page.locator("button", { hasText: "Review" })).toBeVisible();
}

export async function verify_vt(page: Page, search_term: string) {
  await page.getByTitle("VirusTotal").click();
  await expect(page.locator("//h4[@class='modal-title']//span")).toContainText("Search VirusTotal");
  await page.locator("textarea").fill(search_term);
  await expect(page.locator("button", { hasText: "Search" })).toBeVisible();
  await page.locator("button", { hasText: "Search" }).click();
  await page.waitForTimeout(2000);
  await expect(page.locator('//a[contains(text(), "Details")]')).toBeVisible();
  await expect(page.locator('//a[contains(text(), "STIX Objects")]')).toBeVisible();
  await expect(page.locator('//a[contains(text(), "Intel Summary")]')).toBeVisible();
  await expect(page.getByRole("button", { name: "Download" })).toBeVisible();
  await page.locator("button", { hasText: "Confirm" }).click();
  await page.waitForTimeout(2000);
  await page.locator("button", { hasText: "Discard Bundle" }).click();
}

export async function verify_misp(page: Page, search_term: string) {
  await page.getByTitle("MISP").click();
  await expect(page.locator("//span[contains(text(), 'Threat Sharing')]")).toBeVisible();
  await page.locator("textarea").fill(search_term);
  await expect(page.locator("button", { hasText: "Search" })).toBeVisible();
  await page.locator("button", { hasText: "Search" }).click();
  await page.waitForTimeout(2000);
  await expect(page.locator("//h4[@class='modal-title']//span")).toContainText("MISP Result");
  await expect(page.locator("button", { hasText: "Expand All" })).toBeVisible();
  await expect(page.locator("button", { hasText: "Select All" })).toBeVisible();
  await expect(page.locator("button", { hasText: "Previous" })).toBeVisible();
  await expect(page.locator("button", { hasText: "Import" })).toBeVisible();
}

export async function verify_taxii_server_status(page: Page) {
  await page
    .getByRole("link")
    .and(page.locator('[href*="/config"]'))
    .filter({ hasText: "Server" })
    .click();
  await page.waitForTimeout(2000);
  await page.getByRole("paragraph").filter({ hasText: "Currently connected to https" });
}
