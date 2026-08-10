import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";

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

import {
  AgentDocumentAccessDeniedError,
  isAgentPrincipal,
  type AgentPrincipal,
} from "./authorization.js";

export interface AgentServerApplication {
  execute(command: AgentCommand, principal: AgentPrincipal): Promise<AgentCommandAcceptance>;
  listEvents(
    documentRef: string,
    afterCursor: string | undefined,
    principal: AgentPrincipal,
  ): Promise<AgentEvent[]>;
  listActiveContent(documentRef: string, principal: AgentPrincipal): Promise<ActiveContentBlock[]>;
}

export type AgentPrincipalResolver = (
  request: FastifyRequest,
) => AgentPrincipal | undefined | Promise<AgentPrincipal | undefined>;

export interface CreateAgentServerOptions {
  application: AgentServerApplication;
  eventPollIntervalMs?: number;
  resolvePrincipal?: AgentPrincipalResolver;
}

const errorResponseSchema = {
  type: "object",
  additionalProperties: false,
  required: ["error"],
  properties: { error: { type: "string" } },
} as const;

function acceptanceStatusCode(acceptance: AgentCommandAcceptance): 200 | 202 | 409 {
  if (acceptance.status === "accepted") return 202;
  if (acceptance.status === "duplicate") return 200;
  return 409;
}

export function createAgentServer(options: CreateAgentServerOptions): FastifyInstance {
  const server = Fastify({ logger: false });
  const eventPollIntervalMs = options.eventPollIntervalMs ?? 250;

  const resolveRequestPrincipal = async (
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<AgentPrincipal | undefined> => {
    const principal = await options.resolvePrincipal?.(request);
    if (isAgentPrincipal(principal)) return principal;
    await reply.code(401).send({ error: "Authentication required." });
    return undefined;
  };

  const sendDocumentAccessDenied = async (reply: FastifyReply): Promise<FastifyReply> =>
    reply.code(404).send({ error: "Agent resource is unavailable." });

  server.get(
    "/v1/capabilities",
    {
      schema: {
        response: { 200: agentCapabilitiesSchema, 401: errorResponseSchema },
      },
    },
    async (request, reply) => {
      if (!(await resolveRequestPrincipal(request, reply))) return reply;
      return {
        protocolVersion: AGENT_PROTOCOL_VERSION,
        toolCatalogVersion: AGENT_TOOL_CATALOG_VERSION,
        capabilities: { rawReasoning: true as const },
      };
    },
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
          401: errorResponseSchema,
          404: errorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await resolveRequestPrincipal(request, reply);
      if (!principal) return reply;
      try {
        const acceptance = await options.application.execute(
          parseAgentCommand(request.body),
          principal,
        );
        return reply.code(acceptanceStatusCode(acceptance)).send(acceptance);
      } catch (error) {
        if (error instanceof AgentDocumentAccessDeniedError) {
          return sendDocumentAccessDenied(reply);
        }
        throw error;
      }
    },
  );

  server.get(
    "/v1/events",
    {
      schema: {
        querystring: agentEventSubscriptionRequestSchema,
        response: { 401: errorResponseSchema, 404: errorResponseSchema },
      },
    },
    async (request, reply) => {
      const principal = await resolveRequestPrincipal(request, reply);
      if (!principal) return reply;
      const subscriptionRequest = parseAgentEventSubscriptionRequest(request.query);
      let initialEvents: AgentEvent[];
      let initialBlocks: ActiveContentBlock[];
      try {
        [initialEvents, initialBlocks] = await Promise.all([
          options.application.listEvents(
            subscriptionRequest.documentRef,
            subscriptionRequest.afterCursor,
            principal,
          ),
          options.application.listActiveContent(subscriptionRequest.documentRef, principal),
        ]);
      } catch (error) {
        if (error instanceof AgentDocumentAccessDeniedError) {
          return sendDocumentAccessDenied(reply);
        }
        throw error;
      }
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
      const sendPersistentEvents = async (prefetchedEvents?: AgentEvent[]): Promise<void> => {
        const events =
          prefetchedEvents ??
          (await options.application.listEvents(
            subscriptionRequest.documentRef,
            afterCursor,
            principal,
          ));
        for (const event of events) {
          if (sentEventIds.has(event.eventId)) continue;
          sentEventIds.add(event.eventId);
          writeItem(event, event.cursor);
          afterCursor = event.cursor;
        }
      };
      const sendActiveDeltas = async (): Promise<void> => {
        const blocks = await options.application.listActiveContent(
          subscriptionRequest.documentRef,
          principal,
        );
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
        await sendPersistentEvents(initialEvents);
        for (const block of initialBlocks) {
          activeContent.set(block.blockId, { attemptId: block.attemptId, text: block.text });
        }
        writeItem({
          streamItemType: "active_content_snapshot",
          protocolVersion: AGENT_PROTOCOL_VERSION,
          documentRef: subscriptionRequest.documentRef,
          blocks: initialBlocks,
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
