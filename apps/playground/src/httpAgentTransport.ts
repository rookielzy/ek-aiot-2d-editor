import {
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
import type { EditorAgentConfigInput } from "@ek-aiot/2d-editor";

export interface CreateHttpAgentTransportOptions {
  baseUrl: string;
  fetch?: typeof globalThis.fetch;
}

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

  return {
    async negotiateCapabilities(): Promise<unknown> {
      const response = await fetchImplementation(`${baseUrl}/capabilities`, {
        headers: { accept: "application/json" },
      });
      return parseAgentCapabilities(await readJson(response, "Agent capability negotiation"));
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
      const query = new URLSearchParams({ documentRef: parsedRequest.documentRef });
      if (parsedRequest.afterCursor !== undefined) {
        query.set("afterCursor", parsedRequest.afterCursor);
      }

      void (async () => {
        try {
          const response = await fetchImplementation(`${baseUrl}/events?${query.toString()}`, {
            headers: { accept: "text/event-stream" },
            signal: controller.signal,
          });
          if (!response.ok || !response.body) {
            throw new Error(`Agent event subscription failed with HTTP ${response.status}.`);
          }
          const contentType = response.headers.get("content-type") ?? "";
          if (!contentType.includes("text/event-stream")) {
            throw new Error("Agent event subscription did not return an SSE stream.");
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
              if (data) subscriber.onItem(parseAgentStreamItem(JSON.parse(data)));
              boundary = buffer.match(/\r?\n\r?\n/);
            }
          }
        } catch (error) {
          if (!controller.signal.aborted) subscriber.onError(error);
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
): EditorAgentConfigInput {
  return {
    documentRef,
    transport: createHttpAgentTransport({ baseUrl }),
    serverCapabilities: {
      protocolVersion: 1,
      toolCatalogVersion: 1,
      capabilities: { rawReasoning: true },
    },
    documentCommitAdapter: {
      async commitAgentDocument() {
        return { commitId: `reference-commit-${documentRef}`, revision: 0 };
      },
    },
    onDiagnostic: () => undefined,
  };
}
