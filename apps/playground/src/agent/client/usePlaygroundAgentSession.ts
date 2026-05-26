import { computed, ref } from "vue";

import {
  streamPlaygroundAgentRequest,
  type StreamPlaygroundAgentRequestOptions,
} from "./agentClient";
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
  currentAnswer: Readonly<{ value: string }>;
  currentReasoning: Readonly<{ value: string }>;
  streamedToolNames: Readonly<{ value: string[] }>;
  run: (request: PlaygroundAgentRequest) => Promise<PlaygroundAgentResponse>;
  reset: () => void;
}

export function usePlaygroundAgentSession(
  options: StreamPlaygroundAgentRequestOptions = {},
): PlaygroundAgentSession {
  const status = ref<PlaygroundAgentRunStatus>("idle");
  const response = ref<PlaygroundAgentResponse | null>(null);
  const latestProposal = ref<PlaygroundAgentPendingProposal | null>(null);
  const latestAuditRecordId = ref<string | null>(null);
  const errorMessage = ref<string | null>(null);
  const streamedAnswer = ref("");
  const streamedReasoning = ref("");
  const streamedToolNames = ref<string[]>([]);
  let activeRunId = 0;

  const currentAnswer = computed(() => {
    if (status.value === "thinking" || status.value === "streaming") return streamedAnswer.value;
    return response.value?.ok ? response.value.answer : streamedAnswer.value;
  });

  const currentReasoning = computed(() => streamedReasoning.value);

  function addStreamedToolName(toolName: string): void {
    if (streamedToolNames.value.includes(toolName)) return;
    streamedToolNames.value = [...streamedToolNames.value, toolName];
  }

  async function run(request: PlaygroundAgentRequest): Promise<PlaygroundAgentResponse> {
    const runId = activeRunId + 1;
    activeRunId = runId;
    status.value = "thinking";
    errorMessage.value = null;
    response.value = null;
    streamedAnswer.value = "";
    streamedReasoning.value = "";
    streamedToolNames.value = [];

    const result = await streamPlaygroundAgentRequest(request, {
      ...options,
      onEvent: (event) => {
        options.onEvent?.(event);
        if (runId !== activeRunId) return;

        if (event.type === "status") {
          status.value = event.status;
        } else if (event.type === "text_delta") {
          streamedAnswer.value += event.text;
          status.value = "streaming";
        } else if (event.type === "reasoning_delta") {
          streamedReasoning.value += event.text;
        } else if (event.type === "tool_call" || event.type === "tool_result") {
          addStreamedToolName(event.toolName);
        }
      },
    });

    if (runId !== activeRunId) return result;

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
    streamedAnswer.value = "";
    streamedReasoning.value = "";
    streamedToolNames.value = [];
    activeRunId += 1;
  }

  return {
    status,
    response,
    latestProposal: computed(() => latestProposal.value),
    latestAuditRecordId: computed(() => latestAuditRecordId.value),
    errorMessage: computed(() => errorMessage.value),
    currentAnswer,
    currentReasoning,
    streamedToolNames: computed(() => streamedToolNames.value),
    run,
    reset,
  };
}
