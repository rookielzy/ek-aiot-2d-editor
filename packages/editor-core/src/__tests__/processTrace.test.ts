import { it, expect } from "vitest";
import { planProcessTrace, createHeadlessEditor } from "../index";
import { processDocument } from "./pipePlaybackFixture";
it("follows only explicit connected steps, rejecting crossings and missing routes", () => {
  const doc = processDocument(createHeadlessEditor().exportDocument());
  expect(planProcessTrace(doc, ["ab", "bd"])).toEqual({ routes: ["ab-route", "bd-route"] });
  expect(planProcessTrace(doc, ["ab", "xy"])).toEqual({ brokenAt: 1 });
  expect(planProcessTrace(doc, [])).toEqual({ brokenAt: 0 });
  doc.nodes.pop();
  expect(planProcessTrace(doc, ["xy"])).toEqual({ brokenAt: 0 });
});

it("reports the limit for a repeated circuit before allocating overlays", () => {
  const doc = processDocument(createHeadlessEditor().exportDocument());
  doc.topologicalConnections[1]!.target.nodeId = "a";
  const circuit = Array.from({ length: 128 }, () => ["ab", "bc"]).flat();
  expect(planProcessTrace(doc, circuit)).toHaveProperty("routes.length", 256);
  expect(planProcessTrace(doc, [...circuit, "ab"])).toEqual({ brokenAt: 256, reason: "limit" });
});
