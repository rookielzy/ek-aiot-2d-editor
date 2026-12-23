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
