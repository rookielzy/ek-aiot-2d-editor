import type {
  AgentRuntimeClient,
  AgentRuntimeError,
  AgentRuntimeProposeRequest,
  AgentRuntimeProposeResponse,
} from "@ek-aiot/2d-editor-core";

import { hasJsonContentType, isAbortError } from "../transport/http";

export interface CreateAgentRuntimeClientOptions {
  endpoint: string | URL;
  fetch?: typeof globalThis.fetch;
  timeoutMs?: number;
}

function createFailureResponse(params: {
  request: AgentRuntimeProposeRequest;
  error: AgentRuntimeError;
}): AgentRuntimeProposeResponse {
  return {
    agentRuntimeProtocolVersion: params.request.agentRuntimeProtocolVersion,
    canvasIntentIrVersion: params.request.canvasIntentIrVersion,
    timeline: [],
    candidateIntents: [],
    unresolved: [],
    errors: [params.error],
  };
}

function createRequestInit(params: {
  request: AgentRuntimeProposeRequest;
  signal?: AbortSignal;
}): RequestInit {
  return {
    method: "POST",
    credentials: "same-origin",
    headers: {
      "content-type": "application/json",
    },
    body: JSON.stringify(params.request),
    signal: params.signal,
  };
}

export function createAgentRuntimeClient(
  options: CreateAgentRuntimeClientOptions,
): AgentRuntimeClient {
  const endpoint = options.endpoint.toString();
  const fetchImplementation = options.fetch ?? globalThis.fetch;

  return {
    async propose(request) {
      if (typeof fetchImplementation !== "function") {
        return createFailureResponse({
          request,
          error: {
            code: "agent_runtime_unavailable",
            safeSummary: "Agent runtime is unavailable.",
            retryable: true,
          },
        });
      }

      const controller = options.timeoutMs === undefined ? undefined : new AbortController();
      const timeoutId =
        controller === undefined
          ? undefined
          : setTimeout(() => controller.abort(), options.timeoutMs);

      let response: Response;
      try {
        response = await fetchImplementation(
          endpoint,
          createRequestInit({ request, signal: controller?.signal }),
        );
      } catch (error) {
        return createFailureResponse({
          request,
          error: isAbortError(error)
            ? {
                code: "agent_runtime_aborted",
                safeSummary: "Agent runtime request was cancelled.",
                retryable: true,
              }
            : {
                code: "agent_runtime_unavailable",
                safeSummary: "Agent runtime is unavailable.",
                retryable: true,
              },
        });
      } finally {
        if (timeoutId !== undefined) clearTimeout(timeoutId);
      }

      if (!response.ok) {
        return createFailureResponse({
          request,
          error: {
            code: "agent_runtime_request_failed",
            safeSummary: "Agent runtime request failed.",
            retryable: response.status >= 500,
          },
        });
      }

      if (!hasJsonContentType(response.headers)) {
        return createFailureResponse({
          request,
          error: {
            code: "agent_runtime_invalid_response",
            safeSummary: "Agent runtime returned an invalid response.",
            retryable: true,
          },
        });
      }

      try {
        return (await response.json()) as AgentRuntimeProposeResponse;
      } catch {
        return createFailureResponse({
          request,
          error: {
            code: "agent_runtime_invalid_response",
            safeSummary: "Agent runtime returned an invalid response.",
            retryable: true,
          },
        });
      }
    },
  };
}
