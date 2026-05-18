import { computed, ref } from "vue";

import { postPlaygroundAgentRequest, type PostPlaygroundAgentRequestOptions } from "./agentClient";
import type {
  PlaygroundAgentPendingProposal,
  PlaygroundAgentRequest,
  PlaygroundAgentResponse,
  PlaygroundAgentRunStatus,
} from "../types";

export interface PlaygroundAgentSession {
  status: Readonly<{ value: PlaygroundAgentRunStatus }>;
  response: Readonly<{ value: PlaygroundAgentResponse | null }>;
  latestProposal: Readonly<{ value: PlaygroundAgentPendingProposal | null }>;
  latestAuditRecordId: Readonly<{ value: string | null }>;
  errorMessage: Readonly<{ value: string | null }>;
  run: (request: PlaygroundAgentRequest) => Promise<PlaygroundAgentResponse>;
  reset: () => void;
}

export function usePlaygroundAgentSession(
  options: PostPlaygroundAgentRequestOptions = {},
): PlaygroundAgentSession {
  const status = ref<PlaygroundAgentRunStatus>("idle");
  const response = ref<PlaygroundAgentResponse | null>(null);
  const latestProposal = ref<PlaygroundAgentPendingProposal | null>(null);
  const latestAuditRecordId = ref<string | null>(null);
  const errorMessage = ref<string | null>(null);

  async function run(request: PlaygroundAgentRequest): Promise<PlaygroundAgentResponse> {
    status.value = "loading";
    errorMessage.value = null;
    const result = await postPlaygroundAgentRequest(request, options);
    response.value = result;

    if (result.ok) {
      status.value = "success";
      latestProposal.value = result.proposal ?? latestProposal.value;
      latestAuditRecordId.value = result.auditRecordId;
    } else {
      status.value = "error";
      errorMessage.value = result.error.message;
      latestAuditRecordId.value = result.auditRecordId ?? latestAuditRecordId.value;
    }

    return result;
  }

  function reset(): void {
    status.value = "idle";
    response.value = null;
    latestProposal.value = null;
    latestAuditRecordId.value = null;
    errorMessage.value = null;
  }

  return {
    status,
    response,
    latestProposal: computed(() => latestProposal.value),
    latestAuditRecordId: computed(() => latestAuditRecordId.value),
    errorMessage: computed(() => errorMessage.value),
    run,
    reset,
  };
}
