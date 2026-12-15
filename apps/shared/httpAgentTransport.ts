import type { AgentClientConfigInput } from "@ek-aiot/2d-editor-agent";
import type { EditorDocument } from "@ek-aiot/2d-editor-core";
import {
  AGENT_PROTOCOL_VERSION,
  AGENT_TOOL_CATALOG_VERSION,
  parseAgentCapabilities,
  parseAgentCommandAcceptance,
  parseAgentEventSubscriptionRequest,
  parseAgentStreamItem,
  type AgentCommand,
  type AgentCommandAcceptance,
  type AgentEventSubscriber,
  type AgentEventSubscription,
  type AgentEventSubscriptionRequest,
  type AgentTransport,
} from "@ek-aiot/agent-protocol";

export interface CreateHttpAgentTransportOptions {
  baseUrl: string;
  fetch?: typeof globalThis.fetch;
  reconnectDelayMs?: number;
  createId?: () => string;
}

class FatalAgentTransportError extends Error {}

async function readJson(response: Response, label: string): Promise<unknown> {
  if (!response.ok) throw new Error(`${label} failed with HTTP ${response.status}.`);
  return response.json();
}

function frameData(frame: string): string | undefined {
  const data = frame
    .split(/\r?\n/)
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).replace(/^ /, ""))
    .join("\n");
  return data || undefined;
}

function frameEvent(frame: string): string | undefined {
  return frame
    .split(/\r?\n/)
    .find((line) => line.startsWith("event:"))
    ?.slice(6)
    .trim();
}

export function createHttpAgentTransport(options: CreateHttpAgentTransportOptions): AgentTransport {
  const baseUrl = options.baseUrl.replace(/\/+$/, "");
  const fetchImplementation = options.fetch ?? globalThis.fetch;
  const reconnectDelayMs = options.reconnectDelayMs ?? 250;
  const createId = options.createId ?? (() => globalThis.crypto.randomUUID());
  let negotiatedProtocolVersion: AgentCommand["protocolVersion"] = AGENT_PROTOCOL_VERSION;

  return {
    async negotiateCapabilities(): Promise<unknown> {
      const response = await fetchImplementation(`${baseUrl}/capabilities`, {
        headers: { accept: "application/json" },
      });
      const capabilities = parseAgentCapabilities(
        await readJson(response, "Agent capability negotiation"),
      );
      negotiatedProtocolVersion = capabilities.protocolVersion;
      return capabilities;
    },

    async sendCommand(command: AgentCommand): Promise<AgentCommandAcceptance> {
      const response = await fetchImplementation(`${baseUrl}/commands`, {
        method: "POST",
        headers: {
          accept: "application/json",
          "content-type": "application/json",
        },
        body: JSON.stringify(command),
      });
      if (![200, 202, 409].includes(response.status)) {
        throw new Error(`Agent command failed with HTTP ${response.status}.`);
      }
      return parseAgentCommandAcceptance(await response.json());
    },

    subscribe(
      request: AgentEventSubscriptionRequest,
      subscriber: AgentEventSubscriber,
    ): AgentEventSubscription {
      const parsedRequest = parseAgentEventSubscriptionRequest(request);
      const controller = new AbortController();
      let afterCursor = parsedRequest.afterCursor;
      let attemptedInitialClaim = false;

      const waitBeforeReconnect = (): Promise<void> =>
        new Promise((resolve) => globalThis.setTimeout(resolve, reconnectDelayMs));

      const claimUnownedDocument = async (): Promise<boolean> => {
        const claimCommand: AgentCommand = {
          protocolVersion: negotiatedProtocolVersion,
          commandId: createId(),
          commandType: "conversation.create",
          documentRef: parsedRequest.documentRef,
          conversationId: createId(),
          payload: {},
        };
        const claimResponse = await fetchImplementation(`${baseUrl}/commands`, {
          method: "POST",
          headers: {
            accept: "application/json",
            "content-type": "application/json",
          },
          body: JSON.stringify(claimCommand),
          signal: controller.signal,
        });
        if (![200, 202].includes(claimResponse.status)) return false;
        const acceptance = parseAgentCommandAcceptance(await claimResponse.json());
        return acceptance.status === "accepted" || acceptance.status === "duplicate";
      };

      void (async () => {
        while (!controller.signal.aborted) {
          try {
            const query = new URLSearchParams({ documentRef: parsedRequest.documentRef });
            if (afterCursor !== undefined) query.set("afterCursor", afterCursor);
            const response = await fetchImplementation(`${baseUrl}/events?${query.toString()}`, {
              headers: { accept: "text/event-stream" },
              signal: controller.signal,
            });
            if (response.status === 404 && afterCursor === undefined && !attemptedInitialClaim) {
              attemptedInitialClaim = true;
              const claimed = await claimUnownedDocument();
              if (controller.signal.aborted) return;
              if (claimed) continue;
            }
            if (!response.ok || !response.body) {
              const message = `Agent event subscription failed with HTTP ${response.status}.`;
              if (response.status !== 408 && response.status !== 429 && response.status < 500) {
                throw new FatalAgentTransportError(message);
              }
              throw new Error(message);
            }
            const contentType = response.headers.get("content-type") ?? "";
            if (!contentType.includes("text/event-stream")) {
              throw new FatalAgentTransportError(
                "Agent event subscription did not return an SSE stream.",
              );
            }

            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            let buffer = "";
            while (!controller.signal.aborted) {
              const result = await reader.read();
              if (result.done) break;
              buffer += decoder.decode(result.value, { stream: true });
              let boundary = buffer.match(/\r?\n\r?\n/);
              while (boundary?.index !== undefined) {
                const frame = buffer.slice(0, boundary.index);
                buffer = buffer.slice(boundary.index + boundary[0].length);
                if (frameEvent(frame) === "agent-caught-up") {
                  subscriber.onCaughtUp?.();
                  boundary = buffer.match(/\r?\n\r?\n/);
                  continue;
                }
                const data = frameData(frame);
                if (data) {
                  let item;
                  try {
                    item = parseAgentStreamItem(JSON.parse(data));
                  } catch (error) {
                    throw new FatalAgentTransportError(
                      error instanceof Error ? error.message : String(error),
                    );
                  }
                  if (item.streamItemType === "event") afterCursor = item.cursor;
                  subscriber.onItem(item);
                }
                boundary = buffer.match(/\r?\n\r?\n/);
              }
            }
          } catch (error) {
            if (controller.signal.aborted) return;
            if (error instanceof FatalAgentTransportError) {
              subscriber.onError(error);
              return;
            }
          }
          if (!controller.signal.aborted) await waitBeforeReconnect();
        }
      })();

      return {
        unsubscribe() {
          controller.abort();
        },
      };
    },
  };
}

export function createHttpAgentConfig(
  documentRef: string,
  baseUrl: string,
): AgentClientConfigInput<EditorDocument> {
  return {
    documentRef,
    transport: createHttpAgentTransport({ baseUrl }),
    serverCapabilities: {
      protocolVersion: AGENT_PROTOCOL_VERSION,
      toolCatalogVersion: AGENT_TOOL_CATALOG_VERSION,
      capabilities: { rawReasoning: true },
    },
    documentCommitAdapter: {
      async commitAgentDocument(request) {
        return {
          commitId: `reference-commit-${documentRef}-${request.toolCallId}`,
          revision: request.afterRevision,
        };
      },
    },
    onDiagnostic: (diagnostic) => {
      console.error("[playground-agent]", diagnostic);
    },
  };
}
