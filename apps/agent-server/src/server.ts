import Fastify, { type FastifyInstance } from "fastify";

import {
  AGENT_PROTOCOL_VERSION,
  AGENT_TOOL_CATALOG_VERSION,
  agentCapabilitiesSchema,
  agentCommandAcceptanceSchema,
  agentCommandSchema,
  agentEventSubscriptionRequestSchema,
  parseAgentCommand,
  parseAgentEventSubscriptionRequest,
  type AgentCommand,
  type AgentCommandAcceptance,
  type ActiveContentBlock,
  type AgentEvent,
  type AgentStreamItem,
} from "@ek-aiot/agent-protocol";

export interface AgentServerApplication {
  execute(command: AgentCommand): Promise<AgentCommandAcceptance>;
  listEvents(documentRef: string, afterCursor?: string): Promise<AgentEvent[]>;
  listActiveContent(documentRef: string): Promise<ActiveContentBlock[]>;
}

export interface CreateAgentServerOptions {
  application: AgentServerApplication;
  eventPollIntervalMs?: number;
}

function acceptanceStatusCode(acceptance: AgentCommandAcceptance): 200 | 202 | 409 {
  if (acceptance.status === "accepted") return 202;
  if (acceptance.status === "duplicate") return 200;
  return 409;
}

export function createAgentServer(options: CreateAgentServerOptions): FastifyInstance {
  const server = Fastify({ logger: false });
  const eventPollIntervalMs = options.eventPollIntervalMs ?? 250;

  server.get(
    "/v1/capabilities",
    {
      schema: {
        response: { 200: agentCapabilitiesSchema },
      },
    },
    async () => ({
      protocolVersion: AGENT_PROTOCOL_VERSION,
      toolCatalogVersion: AGENT_TOOL_CATALOG_VERSION,
      capabilities: { rawReasoning: true as const },
    }),
  );

  server.post(
    "/v1/commands",
    {
      schema: {
        body: agentCommandSchema,
        response: {
          200: agentCommandAcceptanceSchema,
          202: agentCommandAcceptanceSchema,
          409: agentCommandAcceptanceSchema,
        },
      },
    },
    async (request, reply) => {
      const acceptance = await options.application.execute(parseAgentCommand(request.body));
      return reply.code(acceptanceStatusCode(acceptance)).send(acceptance);
    },
  );

  server.get(
    "/v1/events",
    {
      schema: {
        querystring: agentEventSubscriptionRequestSchema,
      },
    },
    async (request, reply) => {
      const subscriptionRequest = parseAgentEventSubscriptionRequest(request.query);
      reply.hijack();
      reply.raw.writeHead(200, {
        "cache-control": "no-cache, no-transform",
        connection: "keep-alive",
        "content-type": "text/event-stream; charset=utf-8",
      });

      let afterCursor = subscriptionRequest.afterCursor;
      let polling = false;
      let timer: ReturnType<typeof setInterval> | undefined;
      const sentEventIds = new Set<string>();
      const activeContent = new Map<string, { attemptId: string; text: string }>();

      const writeItem = (item: AgentStreamItem, id?: string): void => {
        reply.raw.write(
          `${id ? `id: ${id}\n` : ""}event: agent-stream-item\ndata: ${JSON.stringify(item)}\n\n`,
        );
      };

      const stop = (): void => {
        if (timer) clearInterval(timer);
        timer = undefined;
      };
      const sendPersistentEvents = async (): Promise<void> => {
        const events = await options.application.listEvents(
          subscriptionRequest.documentRef,
          afterCursor,
        );
        for (const event of events) {
          if (sentEventIds.has(event.eventId)) continue;
          sentEventIds.add(event.eventId);
          writeItem(event, event.cursor);
          afterCursor = event.cursor;
        }
      };
      const sendActiveDeltas = async (): Promise<void> => {
        const blocks = await options.application.listActiveContent(subscriptionRequest.documentRef);
        const currentBlockIds = new Set(blocks.map((block) => block.blockId));
        const structureChanged =
          [...activeContent.keys()].some((blockId) => !currentBlockIds.has(blockId)) ||
          blocks.some((block) => {
            const previous = activeContent.get(block.blockId);
            return previous !== undefined && previous.attemptId !== block.attemptId;
          });
        if (structureChanged) {
          writeItem({
            streamItemType: "active_content_snapshot",
            protocolVersion: AGENT_PROTOCOL_VERSION,
            documentRef: subscriptionRequest.documentRef,
            blocks,
          });
          activeContent.clear();
          for (const block of blocks) {
            activeContent.set(block.blockId, { attemptId: block.attemptId, text: block.text });
          }
          return;
        }
        for (const block of blocks) {
          const previous = activeContent.get(block.blockId);
          const previousText = previous?.attemptId === block.attemptId ? previous.text : "";
          const offset = previousText.length;
          if (block.text.length > offset && block.text.startsWith(previousText)) {
            writeItem({
              streamItemType: "content_delta",
              protocolVersion: AGENT_PROTOCOL_VERSION,
              documentRef: subscriptionRequest.documentRef,
              conversationId: block.conversationId,
              turnId: block.turnId,
              blockId: block.blockId,
              attemptId: block.attemptId,
              kind: block.kind,
              offset,
              text: block.text.slice(offset),
            });
          }
          activeContent.set(block.blockId, { attemptId: block.attemptId, text: block.text });
        }
      };
      const poll = async (): Promise<void> => {
        if (polling || reply.raw.destroyed) return;
        polling = true;
        try {
          await sendPersistentEvents();
          await sendActiveDeltas();
        } catch (error) {
          stop();
          reply.raw.destroy(error instanceof Error ? error : new Error(String(error)));
        } finally {
          polling = false;
        }
      };

      reply.raw.on("close", stop);
      try {
        await sendPersistentEvents();
        const blocks = await options.application.listActiveContent(subscriptionRequest.documentRef);
        for (const block of blocks) {
          activeContent.set(block.blockId, { attemptId: block.attemptId, text: block.text });
        }
        writeItem({
          streamItemType: "active_content_snapshot",
          protocolVersion: AGENT_PROTOCOL_VERSION,
          documentRef: subscriptionRequest.documentRef,
          blocks,
        });
      } catch (error) {
        stop();
        reply.raw.destroy(error instanceof Error ? error : new Error(String(error)));
      }
      if (!reply.raw.destroyed) {
        reply.raw.write("event: agent-caught-up\ndata: {}\n\n");
        timer = setInterval(() => void poll(), eventPollIntervalMs);
      }
    },
  );

  return server;
}
