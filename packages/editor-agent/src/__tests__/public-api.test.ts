import { readFile } from "node:fs/promises";

import { describe, expect, it } from "vitest";

import * as agent from "../index";

describe("editor-agent public boundary", () => {
  it("exports framework-neutral contracts, projection, compiler, client and runtime", () => {
    expect(agent.parseCanvasChangePlan).toBeTypeOf("function");
    expect(agent.negotiatePlanningCapabilities).toBeTypeOf("function");
    expect(agent.createCanvasPlanningProjection).toBeTypeOf("function");
    expect(agent.choosePlanningContextPolicy).toBeTypeOf("function");
    expect(agent.createDefaultAgentCapabilityPolicy).toBeTypeOf("function");
    expect(agent.compileCanvasChangePlan).toBeTypeOf("function");
    expect(agent.executeCompiledPlan).toBeTypeOf("function");
    expect(agent.createHttpCanvasAgentClient).toBeTypeOf("function");
    expect(agent.createCanvasAgentRuntime).toBeTypeOf("function");
  });

  it("keeps orchestration, providers and UI frameworks outside package dependencies", async () => {
    const packageJson = JSON.parse(
      await readFile(new URL("../../package.json", import.meta.url), "utf8"),
    ) as { dependencies?: Record<string, string> };

    expect(Object.keys(packageJson.dependencies ?? {})).toEqual(["@ek-aiot/2d-editor-core"]);
    for (const name of [
      "LangGraph",
      "LangSmith",
      "DeepSeek",
      "ChatOpenAI",
      "Konva",
      "Vue",
      "React",
    ] as const) {
      expect(agent).not.toHaveProperty(name);
    }
  });
});
