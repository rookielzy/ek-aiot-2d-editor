import type { ApplyAgentProposalResult, AgentProposal } from "@ek-aiot/2d-editor-core";
import { applyAgentProposalToDocument } from "@ek-aiot/2d-editor-core";

import type { MaterialItem } from "../../../types/schema";
import type { EditorStore } from "../../editor.store";

export function applyAgentProposal(
  this: EditorStore,
  params: {
    proposal: AgentProposal;
    materials?: readonly MaterialItem[];
  },
): ApplyAgentProposalResult {
  const result = applyAgentProposalToDocument({
    proposal: params.proposal,
    document: this.exportDocument(),
    materials: params.materials ?? this.materials,
  });

  if (!result.ok) return result;

  this.checkpointHistory();
  this.applyDocument(result.nextDocument);
  return result;
}
