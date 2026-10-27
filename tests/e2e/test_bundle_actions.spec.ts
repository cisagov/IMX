import { errorMonitor } from "node:events";
import { test, expect } from "./playwright/fixtures";
import {
  delete_saved_bundle,
  reset_bundle,
  save_bundle,
  upload_bundle,
  verify_saved_bundle,
} from "./utils/common_actions";

test("save_bundle", async ({ authenticatedPage }) => {
  try {
    const bundle_name = Math.random().toString(36).substring(2, 12);
    await save_bundle(authenticatedPage, bundle_name);
    await verify_saved_bundle(authenticatedPage, bundle_name);

    //Now delete the saved bundle
    await delete_saved_bundle(authenticatedPage, bundle_name);
  } catch (error) {
    throw error;
  }
});

test("reset_bundle", async ({ authenticatedPage }) => {
  try {
    await reset_bundle(authenticatedPage);
  } catch (error) {
    throw error;
  }
});

test("upload_bundle", async ({ authenticatedPage }) => {
  try {
    await upload_bundle(authenticatedPage);
  } catch (error) {
    throw error;
  }
});
