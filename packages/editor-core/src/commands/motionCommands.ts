import { validScenarios } from "../types/scenario";
import { copyRotation } from "../runtime/conditions";
import type {
  StyleRule,
  Emphasis,
  PathTrace,
  Mechanical,
  RangeFill,
  CanvasPurpose,
  BodyTransform,
  RotationRule,
  NodeInstance,
} from "../types/schema";
import { cloneTransform } from "./documentOperations";
import { issueDocumentCommand } from "./commandIssuer";
import type { DocumentCommand } from "./types";

export function createSetCanvasPurposeCommand(purpose: CanvasPurpose): DocumentCommand {
  return issueDocumentCommand({ type: "canvas.set-purpose" }, { purpose }, (draft, intent) => {
    if ((draft.canvas.motion?.purpose ?? "monitoring") !== intent.purpose)
      draft.canvas.motion = { ...draft.canvas.motion, purpose: intent.purpose };
    return {};
  });
}

function removeEffect(node: NodeInstance, key: keyof NonNullable<NodeInstance["motion"]>) {
  if (!node.motion) return;
  delete node.motion[key];
  if (!Object.keys(node.motion).length) delete node.motion;
}
export function createSetRotationRuleCommand(
  nodeId: string,
  rotation: RotationRule | null,
): DocumentCommand {
  return issueDocumentCommand(
    { type: "node.motion.set-rotation" },
    { nodeId, rotation },
    (draft, intent) => {
      const node = draft.nodes.find((item) => item.id === intent.nodeId);
      if (!node) return {};
      if (intent.rotation === null) removeEffect(node, "rotation");
      else node.motion = { ...node.motion, rotation: copyRotation(intent.rotation) };
      return {};
    },
  );
}

export function createSetStyleRulesCommand(nodeId: string, styles: StyleRule[]): DocumentCommand {
  return issueDocumentCommand(
    { type: "node.motion.set-styles" },
    { nodeId, styles },
    (draft, intent) => {
      const node = draft.nodes.find((item) => item.id === intent.nodeId);
      if (!node) return {};
      if (!intent.styles.length) removeEffect(node, "styles");
      else node.motion = { ...node.motion, styles: intent.styles.map((rule) => ({ ...rule })) };
      return {};
    },
  );
}

export function createSetBodyTransformCommand(
  nodeId: string,
  transform: BodyTransform | null,
): DocumentCommand {
  return issueDocumentCommand(
    { type: "node.motion.set-transform" },
    { nodeId, transform },
    (draft, intent) => {
      const node = draft.nodes.find((item) => item.id === intent.nodeId);
      if (!node) return {};
      if (intent.transform === null) removeEffect(node, "transform");
      else node.motion = { ...node.motion, transform: cloneTransform(intent.transform) };
      return {};
    },
  );
}

export function createSetTraceCommand(nodeId: string, trace: PathTrace | null): DocumentCommand {
  return issueDocumentCommand(
    { type: "node.motion.set-trace" },
    { nodeId, trace },
    (draft, intent) => {
      const node = draft.nodes.find((item) => item.id === intent.nodeId);
      if (!node) return {};
      if (intent.trace === null) removeEffect(node, "trace");
      else node.motion = { ...node.motion, trace: { ...intent.trace } };
      return {};
    },
  );
}
export function createSetEmphasisCommand(
  nodeId: string,
  emphasis: Emphasis | null,
): DocumentCommand {
  return issueDocumentCommand(
    { type: "node.motion.set-emphasis" },
    { nodeId, emphasis },
    (draft, intent) => {
      const node = draft.nodes.find((item) => item.id === intent.nodeId);
      if (!node) return {};
      if (intent.emphasis === null) removeEffect(node, "emphasis");
      else node.motion = { ...node.motion, emphasis: { ...intent.emphasis } };
      return {};
    },
  );
}
export function createSetRangeFillCommand(
  nodeId: string,
  rangeFill: RangeFill | null,
): DocumentCommand {
  return issueDocumentCommand(
    { type: "node.motion.set-range-fill" },
    { nodeId, rangeFill },
    (draft, intent) => {
      const node = draft.nodes.find((item) => item.id === intent.nodeId);
      if (!node) return {};
      if (intent.rangeFill === null) removeEffect(node, "rangeFill");
      else node.motion = { ...node.motion, rangeFill: { ...intent.rangeFill } };
      return {};
    },
  );
}
export function createSetMechanicalCommand(
  nodeId: string,
  mechanical: Mechanical | null,
): DocumentCommand {
  return issueDocumentCommand(
    { type: "node.motion.set-mechanical" },
    { nodeId, mechanical },
    (draft, intent) => {
      const node = draft.nodes.find((item) => item.id === intent.nodeId);
      if (!node) return {};
      if (intent.mechanical === null) removeEffect(node, "mechanical");
      else node.motion = { ...node.motion, mechanical: { ...intent.mechanical } };
      return {};
    },
  );
}

export function createSetMotionEventsCommand(
  nodeId: string,
  events: readonly import("../runtime/motionEvents").MotionEventRule[],
): DocumentCommand {
  return issueDocumentCommand(
    { type: "node.motion.set-events" },
    { nodeId, events: [...events] },
    (draft, intent) => {
      const node = draft.nodes.find((n) => n.id === intent.nodeId);
      if (node) {
        if (!intent.events.length) removeEffect(node, "events");
        else node.motion = { ...node.motion, events: intent.events.map((rule) => ({ ...rule })) };
      }
      return {};
    },
  );
}

export function createSaveScenarioCommand(
  scenario: import("../types/scenario").SimulationScenario,
): DocumentCommand {
  if (!validScenarios([scenario])) throw new Error("Invalid simulation scenario");
  return issueDocumentCommand(
    { type: "canvas.save-scenario" },
    {
      scenario: {
        name: scenario.name,
        frames: scenario.frames.map(({ at, inputs }) => ({ at, inputs: [...inputs] })),
      },
    },
    (draft, { scenario }) => {
      const motion = (draft.canvas.motion ??= { purpose: "monitoring" });
      motion.scenarios = [
        ...(motion.scenarios ?? []).filter((item) => item.name !== scenario.name),
        structuredClone(scenario),
      ];
      return {};
    },
  );
}
