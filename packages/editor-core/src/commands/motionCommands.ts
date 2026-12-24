import { copyFrameAsset, type FrameAsset } from "../materials/frameAsset";
import { cloneSvgPart, pendingRotation, type SvgPartChange } from "../materials/svgPart";
import { type CustomEffect, copyCustom } from "../runtime/customEffect";
import { canEnableMotion, motionKey, listMotionRules } from "../runtime/motionManager";
import { cloneSequenceStep, validScenarios } from "../types/scenario";
import { copyRotation } from "../runtime/conditions";
import type {
  StyleRule,
  Emphasis,
  PathTrace,
  PathTravel,
  Mechanical,
  RangeFill,
  CanvasPurpose,
  BodyTransform,
  RotationRule,
  NodeInstance,
} from "../types/schema";
import { cloneTransform } from "./documentOperations";
import { allocateCommandIdentity } from "./contentCommandSupport";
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
export function createSetFrameAssetCommand(
  nodeId: string,
  asset: import("./types").DeepReadonly<FrameAsset> | null,
): DocumentCommand {
  return issueDocumentCommand(
    { type: "node.set-frame-asset" },
    { nodeId, asset: asset ? copyFrameAsset(asset) : null },
    (draft, intent) => {
      const node = draft.nodes.find((n) => n.id === intent.nodeId);
      if (node) {
        if (intent.asset) node.frameAsset = copyFrameAsset(intent.asset);
        else delete node.frameAsset;
      }
      return {};
    },
  );
}
export function createSetBitmapLayersCommand(
  nodeId: string,
  layers: readonly import("../types/schema").BitmapLayer[] | null,
): DocumentCommand {
  return issueDocumentCommand(
    { type: "node.set-bitmap-layers" },
    { nodeId, layers: layers ? [...layers] : null },
    (draft, intent) => {
      const node = draft.nodes.find((n) => n.id === intent.nodeId);
      if (node) {
        if (intent.layers) node.bitmapLayers = intent.layers.map((layer) => ({ ...layer }));
        else delete node.bitmapLayers;
      }
      return {};
    },
  );
}
export function createSetSvgPartCommand(nodeId: string, part: SvgPartChange): DocumentCommand {
  return issueDocumentCommand({ type: "node.set-svg-part" }, { nodeId, part }, (draft, intent) => {
    const node = draft.nodes.find((n) => n.id === intent.nodeId);
    if (!node) return {};
    if (intent.part === "inherit") {
      delete node.svgPart;
      return {};
    }
    const next = intent.part ? cloneSvgPart(intent.part) : null;
    node.svgPart = next;
    // Removing a part keeps its rule available for explicit repair.
    if (next && !node.motion?.rotation) {
      const rotation = pendingRotation(next);
      if (rotation) node.motion = { ...node.motion, rotation };
    }
    return {};
  });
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

export function createSetTravelCommand(nodeId: string, travel: PathTravel | null): DocumentCommand {
  return issueDocumentCommand(
    { type: "node.motion.set-travel" },
    { nodeId, travel },
    (draft, intent) => {
      const node = draft.nodes.find((n) => n.id === intent.nodeId);
      if (node) {
        if (!intent.travel) removeEffect(node, "travel");
        else node.motion = { ...node.motion, travel: structuredClone(intent.travel) };
      }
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

export function createSequenceGroupCommand(
  action: { ids: string[] } | { ungroup: string },
): DocumentCommand {
  const groupId = "ids" in action ? allocateCommandIdentity("Sequence group") : action.ungroup;
  return issueDocumentCommand(
    { type: "node.motion.sequence-group" },
    { groupId, ids: "ids" in action ? action.ids : null },
    (draft, { groupId, ids }) => {
      const selected = new Set(ids);
      // Wrapping any member includes its entire outer group.
      const roots = new Set(
        draft.nodes.flatMap((n) =>
          selected.has(n.id) && n.sequence?.groups ? [n.sequence.groups[0]!] : [],
        ),
      );
      for (const { id, sequence } of draft.nodes) {
        if (!sequence) continue;
        const path = sequence.groups ?? [];
        if (ids) {
          if (selected.has(id) || (path.length && roots.has(path[0]!)))
            sequence.groups = [groupId, ...path];
        } else if (path.includes(groupId)) {
          sequence.groups = path.filter((g) => g !== groupId);
          if (!sequence.groups.length) delete sequence.groups;
        }
      }
      return {};
    },
  );
}
export function createSetSequenceStepCommand(
  nodeId: string,
  step: NonNullable<NodeInstance["sequence"]> | null,
): DocumentCommand {
  return issueDocumentCommand(
    { type: "node.motion.sequence" },
    { nodeId, step: step ?? null },
    (draft, intent) => {
      const node = draft.nodes.find((n) => n.id === intent.nodeId);
      if (node) {
        if (intent.step) node.sequence = cloneSequenceStep(intent.step);
        else delete node.sequence;
      }
      return {};
    },
  );
}
export function createApplySequencePlanCommand(plan: {
  steps: readonly { nodeId: string; step: NonNullable<NodeInstance["sequence"]> }[];
  clearNodeIds?: readonly string[];
}): DocumentCommand {
  const steps = plan.steps.map(({ nodeId, step }) => ({
    nodeId,
    step: cloneSequenceStep(step),
  }));
  const clearNodeIds = [...new Set(plan.clearNodeIds ?? [])];
  return issueDocumentCommand(
    { type: "node.motion.sequence-plan" },
    { steps, clearNodeIds },
    (draft, intent) => {
      const byId = new Map(draft.nodes.map((node) => [node.id, node]));
      for (const nodeId of intent.clearNodeIds) {
        const node = byId.get(nodeId);
        if (node) delete node.sequence;
      }
      for (const { nodeId, step } of intent.steps) {
        const node = byId.get(nodeId);
        if (node) node.sequence = cloneSequenceStep(step);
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

export type MotionBatchAction = "enable" | "disable" | "delete";
export function createManageMotionCommand(
  keys: string[],
  action: MotionBatchAction,
): DocumentCommand {
  return issueDocumentCommand({ type: "node.motion.manage" }, { keys, action }, (draft, intent) => {
    const selected = new Set(intent.keys);
    const enabled = intent.action === "enable",
      remove = intent.action === "delete";
    if (enabled)
      for (const row of listMotionRules(draft)) if (!canEnableMotion(row)) selected.delete(row.key);
    for (const n of draft.nodes) {
      const m = n.motion,
        g = n.geometryData;
      if (g && selected.has(motionKey(n.id, "flow"))) {
        if (remove) {
          for (const key of [
            "flowPending",
            "flowEnabled",
            "flowStyle",
            "flowBinding",
            "flowSpeedBinding",
            "flowSpeedMode",
            "flowSpeed",
            "flowActiveValues",
            "flowReverseValues",
            "signedFlow",
          ] as const)
            delete g[key];
        } else g.flowEnabled = enabled;
      }
      if (!m) continue;
      for (const kind of [
        "rotation",
        "mechanical",
        "rangeFill",
        "travel",
        "trace",
        "emphasis",
      ] as const) {
        const rule = m[kind];
        if (rule && selected.has(motionKey(n.id, kind))) {
          if (remove) removeEffect(n, kind);
          else rule.enabled = enabled;
        }
      }
      function keep(
        kind: "transform" | "styles" | "events",
        id: string,
        rule: { enabled?: boolean },
      ) {
        if (!selected.has(motionKey(n.id, kind, id))) return true;
        if (!remove) rule.enabled = enabled;
        return !remove;
      }
      for (const kind of ["styles", "events"] as const) {
        const rules = m[kind];
        if (!rules) continue;
        for (let i = rules.length - 1; i >= 0; i--) {
          const rule = rules[i]!;
          if (!keep(kind, rule.id, rule)) rules.splice(i, 1);
        }
        if (!rules.length) removeEffect(n, kind);
      }
      if (m.transform) {
        const { additional, ...first } = m.transform;
        const [head, ...tail] = [first, ...(additional ?? [])].filter((rule, i) =>
          keep("transform", String(i), rule),
        );
        if (!head) removeEffect(n, "transform");
        else m.transform = tail.length ? { ...head, additional: tail } : head;
      }
    }
    return {};
  });
}
export function createSetCustomEffectCommand(
  nodeId: string,
  custom: CustomEffect | null,
): DocumentCommand {
  return issueDocumentCommand(
    { type: "node.motion.set-custom" },
    { nodeId, custom },
    (draft, intent) => {
      const node = draft.nodes.find((item) => item.id === intent.nodeId);
      if (!node) return {};
      if (intent.custom === null) removeEffect(node, "custom");
      else node.motion = { ...node.motion, custom: copyCustom(intent.custom) };
      return {};
    },
  );
}
