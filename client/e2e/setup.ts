import { request } from "@playwright/test";

export default async function waitForServices() {
  // A listening TCP port is insufficient: wait for each dependency's ready URL.
  const endpoints = (process.env.E2E_SERVICE_URLS || "")
    .split(",")
    .map((url) => url.trim())
    .filter(Boolean);
  const client = await request.newContext();
  try {
    for (const url of endpoints) {
      const deadline = Date.now() + 60_000;
      let ready = false;
      while (Date.now() < deadline) {
        try {
          const response = await client.get(url, { timeout: 2_000 });
          ready = response.ok();
          await response.dispose();
          if (ready) break;
        } catch {
          // Retry connection failures until the readiness deadline.
        }
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      if (!ready) throw new Error("An E2E dependency did not become ready within 60 seconds");
    }
  } finally {
    await client.dispose();
  }
}
