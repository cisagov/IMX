import { test, expect } from "./playwright/fixtures";
import {
  verify_analyst1,
  verify_vt,
  verify_misp,
  verify_taxii_server_status,
} from "./utils/common_actions";

test("analyst1_integration", async ({ authenticatedPage }) => {
  try {
    await authenticatedPage.getByRole("link", { name: "Editor" }).click();
    await verify_analyst1(authenticatedPage, "test");
  } catch (error) {
    throw error;
  }
});

test("vt_integration", async ({ authenticatedPage }) => {
  try {
    await authenticatedPage.getByRole("link", { name: "Editor" }).click();
    await verify_vt(authenticatedPage, "example.com");
  } catch (error) {
    throw error;
  }
});

test("misp_integration", async ({ authenticatedPage }) => {
  try {
    await authenticatedPage.getByRole("link", { name: "Editor" }).click();
    await verify_misp(authenticatedPage, "test");
  } catch (error) {
    throw error;
  }
});

test("taxii connectivity", async ({ authenticatedPage }) => {
  try {
    await verify_taxii_server_status(authenticatedPage);
  } catch (error) {
    throw error;
  }
});
