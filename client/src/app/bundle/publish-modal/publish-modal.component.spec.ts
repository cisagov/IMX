import { PublishModalComponent } from "./publish-modal.component";

describe("MISP credential selection", () => {
  function component(url: string, configuredUrl: string, configured = true) {
    const instance = Object.create(PublishModalComponent.prototype) as PublishModalComponent;
    instance["mispUrl"] = url;
    instance["mispApi"] = "";
    instance["mispServers"] = [{ url: configuredUrl, configured }];
    return instance;
  }

  it("matches configured servers while ignoring only trailing slashes", () => {
    expect(
      component("https://misp.example.test///", "https://misp.example.test/")[
        "hasMispCredentials"
      ](),
    ).toBe(true);
    expect(
      component("https://misp.example.test/other", "https://misp.example.test/")[
        "hasMispCredentials"
      ](),
    ).toBe(false);
    expect(
      component("https://misp.example.test/", "https://misp.example.test/", false)[
        "hasMispCredentials"
      ](),
    ).toBe(false);
  });

  it("handles long internal and trailing slash runs without backtracking", () => {
    const url = "https://misp.example.test/" + "/".repeat(50_000) + "entry";
    expect(component(url, url + "/".repeat(50_000))["hasMispCredentials"]()).toBe(true);
    expect(component(url, url + "other")["hasMispCredentials"]()).toBe(false);
  });
});

describe("MISP conversion", () => {
  it("sends the title entered on the MISP page, not the bundle name", async () => {
    const stixToMisp = vi.fn().mockResolvedValue({ Event: {} });
    const instance = Object.create(PublishModalComponent.prototype) as PublishModalComponent;
    Object.defineProperty(instance, "mispStix", { value: { stixToMisp } });
    instance.bundle = { type: "bundle", id: "bundle--1", objects: [] } as never;
    instance.reportName = "";
    instance["mispTitle"] = "Typed on the MISP page";
    instance["mispProducer"] = "imx";

    instance["convertStixToMisp"]();
    await Promise.resolve();

    expect(stixToMisp).toHaveBeenCalledWith({
      producer: "imx",
      title: "Typed on the MISP page",
      bundle: instance.bundle,
    });
  });
});
