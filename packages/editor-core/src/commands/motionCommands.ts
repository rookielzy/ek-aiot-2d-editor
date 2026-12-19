import type { CanvasPurpose, BodyTransform, RotationRule } from "../types/schema";
import { issueDocumentCommand } from "./commandIssuer";
import type { DocumentCommand } from "./types";

export function createSetCanvasPurposeCommand(purpose: CanvasPurpose): DocumentCommand {
  return issueDocumentCommand({ type: "canvas.set-purpose" }, { purpose }, (draft, intent) => {
    if ((draft.canvas.motion?.purpose ?? "monitoring") !== intent.purpose)
      draft.canvas.motion = { purpose: intent.purpose };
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
      if (intent.rotation === null) {
        if (node.motion?.transform) delete node.motion.rotation;
        else delete node.motion;
      } else node.motion = { ...node.motion, rotation: { ...intent.rotation } };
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
      if (node) {
        if (intent.transform) node.motion = { ...node.motion, transform: { ...intent.transform } };
        else if (node.motion?.rotation) delete node.motion.transform;
        else delete node.motion;
      }
      return {};
    },
  );
}
