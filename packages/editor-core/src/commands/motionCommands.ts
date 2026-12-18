import type { CanvasPurpose, RotationRule } from "../types/schema";
import { issueDocumentCommand } from "./commandIssuer";
import type { DocumentCommand } from "./types";

export function createSetCanvasPurposeCommand(purpose: CanvasPurpose): DocumentCommand {
  return issueDocumentCommand({ type: "canvas.setPurpose" }, { purpose }, (draft, intent) => {
    if ((draft.canvas.motion?.purpose ?? "monitoring") !== intent.purpose)
      draft.canvas.motion = { purpose: intent.purpose };
    return {};
  });
}

export function createSetRotationCommand(
  nodeId: string,
  rotation: RotationRule | null,
): DocumentCommand {
  return issueDocumentCommand(
    { type: "node.setRotation" },
    { nodeId, rotation },
    (draft, intent) => {
      const node = draft.nodes.find((item) => item.id === intent.nodeId);
      if (!node) return {};
      if (intent.rotation === null) delete node.motion;
      else node.motion = { rotation: { ...intent.rotation } };
      return {};
    },
  );
}
