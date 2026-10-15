import { describe, expect, it } from "vitest";
import { createBindingValidationSession } from "@ek-aiot/2d-editor-core";

import { createDemoBindingCatalog } from "../../../shared/bindingCatalogDemo";
import { createTopologyFixtureDocument } from "../topologyFixtures";

describe("binding validation playground demo", () => {
  it("resolves found, confirmed-missing and unverified for the switchable demo device", async () => {
    const catalog = createDemoBindingCatalog("validation")!;
    const session = createBindingValidationSession(catalog);
    await expect(
      session.resolve({ deviceId: "SWITCH_1", propertyId: "temp_in" }),
    ).resolves.toMatchObject({ status: "found" });
    await expect(
      session.resolve({ deviceId: "SWITCH_1", propertyId: "temp_out" }),
    ).resolves.toEqual({ status: "missing" });
    await expect(session.resolve({ deviceId: "SWITCH_1", propertyId: "alarm" })).resolves.toEqual({
      status: "unknown",
    });
    session.dispose();
  });

  it("keeps the custom metadata and rule identifiers the demo relies on", () => {
    const document = createTopologyFixtureDocument("binding-validation");
    const node = document.nodes[0]!;
    expect(node.businessData.deviceInfo).toMatchObject({ isBound: true, deviceId: "DEMO_1" });
    expect(node.businessData.dataBindings[0]).toMatchObject({
      propertyId: "temp_in",
      propertyName: "进水温度（自定义）",
      format: { unit: "°C", precision: 2, prefix: "T1=" },
    });
    expect(node.businessData.dataBindings[1]).toMatchObject({ propertyId: "temp_out" });
    expect(
      node.runtimeStyle!.visualRules!.map((rule) => `${rule.target}:${rule.propertyId}`),
    ).toEqual(["fill:temp_in", "opacity:temp_out", "blink:alarm"]);
  });
});
