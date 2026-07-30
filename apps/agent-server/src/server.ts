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
  type AgentEvent,
} from "@ek-aiot/agent-protocol";

export interface AgentServerApplication {
  execute(command: AgentCommand): Promise<AgentCommandAcceptance>;
  listEvents(documentRef: string, afterCursor?: string): Promise<AgentEvent[]>;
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
      if (
        subscriptionRequest.afterCursor !== undefined &&
        !/^[0-9]+$/.test(subscriptionRequest.afterCursor)
      ) {
        return reply.code(400).send({ error: "afterCursor is not a reference-server cursor." });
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

      const stop = (): void => {
        if (timer) clearInterval(timer);
        timer = undefined;
      };
      const poll = async (): Promise<void> => {
        if (polling || reply.raw.destroyed) return;
        polling = true;
        try {
          const events = await options.application.listEvents(
            subscriptionRequest.documentRef,
            afterCursor,
          );
          for (const event of events) {
            if (sentEventIds.has(event.eventId)) continue;
            sentEventIds.add(event.eventId);
            reply.raw.write(
              `id: ${event.cursor}\nevent: agent-stream-item\ndata: ${JSON.stringify(event)}\n\n`,
            );
            afterCursor = event.cursor;
          }
        } catch (error) {
          stop();
          reply.raw.destroy(error instanceof Error ? error : new Error(String(error)));
        } finally {
          polling = false;
        }
      };

      reply.raw.on("close", stop);
      await poll();
      if (!reply.raw.destroyed) timer = setInterval(() => void poll(), eventPollIntervalMs);
    },
  );

  return server;
}
