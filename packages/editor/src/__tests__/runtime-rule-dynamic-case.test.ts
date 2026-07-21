import { describe, expect, it } from "vitest";

import type { RuntimeVisualRule } from "../types/schema";
import {
  createRuntimeRuleCaseIdentity,
  patchRuntimeRuleDynamicCase,
} from "../app/composables/useRuntimeRuleDrafts";

describe("runtime rule dynamic case patch", () => {
  it("uses semantic case identity rather than a persisted array index", () => {
    const rule: RuntimeVisualRule = {
      id: "rule-a",
      propertyId: "state",
      target: "fill",
      mode: "enum",
      cases: [
        { when: "open", value: "#00ff00" },
        { when: "closed", value: "#ff0000" },
      ],
    };
    const identity = createRuntimeRuleCaseIdentity(rule, 1);
    if (!identity) throw new Error("Missing identity");
    const reordered: RuntimeVisualRule = { ...rule, cases: [rule.cases[1]!, rule.cases[0]!] };
    const patched = patchRuntimeRuleDynamicCase(reordered, identity, {
      mode: "enum",
      field: "value",
      value: "#abcdef",
    });
    expect(patched?.cases[0]?.value).toBe("#abcdef");
    expect(rule.cases[1]?.value).toBe("#ff0000");
  });

  it("patches threshold bounds and rejects a mismatched value kind", () => {
    const rule: RuntimeVisualRule = {
      id: "rule-b",
      propertyId: "temperature",
      target: "opacity",
      mode: "threshold",
      cases: [{ when: { min: 10 }, value: 0.5 }],
    };
    const identity = createRuntimeRuleCaseIdentity(rule, 0);
    if (!identity) throw new Error("Missing identity");
    expect(
      patchRuntimeRuleDynamicCase(rule, identity, { mode: "threshold", field: "max", value: 20 })
        ?.cases[0]?.when,
    ).toEqual({ min: 10, max: 20 });
    expect(
      patchRuntimeRuleDynamicCase(rule, identity, {
        mode: "threshold",
        field: "value",
        value: "bad",
      }),
    ).toBeNull();
  });
});
