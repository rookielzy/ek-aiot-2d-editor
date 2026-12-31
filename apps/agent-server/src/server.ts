import { createUuid } from "@ek-aiot/uuid";
import { performance } from "node:perf_hooks";

import Fastify, {
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
  type FastifySchemaCompiler,
} from "fastify";

import {
  AGENT_PROTOCOL_VERSION,
  AGENT_PROTOCOL_V1,
  AGENT_PROTOCOL_V2,
  AGENT_TOOL_CATALOG_VERSION,
  agentCapabilitiesV1Schema,
  agentCapabilitiesV2Schema,
  agentCommandAcceptanceSchema,
  agentCommandSchema,
  agentCommandV1Schema,
  agentCommandV2Schema,
  agentEventSubscriptionRequestSchema,
  parseAgentCommandV1,
  parseAgentCommandV2,
  parseAgentEventSubscriptionRequest,
  type AgentCommand,
  type AgentConversationSettings,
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
import { noopOperationalLogger, type OperationalLogger } from "./operational-logger.js";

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

export type AgentServerReadiness =
  | { status: "ready" }
  | {
      status: "not_ready";
      reason: "migrations_pending" | "postgres_unavailable" | "shutting_down";
    };

export interface AgentServerHealth {
  isLive(): boolean;
  checkReadiness(): Promise<AgentServerReadiness>;
}

export interface CreateAgentServerOptions {
  application: AgentServerApplication;
  eventPollIntervalMs?: number;
  health?: AgentServerHealth;
  logger?: OperationalLogger;
  resolvePrincipal?: AgentPrincipalResolver;
  conversationSettings?: Readonly<AgentConversationSettings>;
}

const errorResponseSchema = {
  type: "object",
  additionalProperties: false,
  required: ["error"],
  properties: { error: { type: "string" } },
} as const;

const livenessResponseSchema = {
  type: "object",
  additionalProperties: false,
  required: ["status"],
  properties: { status: { const: "live" } },
} as const;

const readinessResponseSchema = {
  type: "object",
  additionalProperties: false,
  required: ["status"],
  properties: {
    status: { enum: ["ready", "not_ready"] },
    reason: { enum: ["migrations_pending", "postgres_unavailable", "shutting_down"] },
  },
} as const;

const agentThinkingCapabilityResponseSchema = {
  type: agentCapabilitiesV2Schema.properties.capabilities.properties.thinking.type,
  properties: agentCapabilitiesV2Schema.properties.capabilities.properties.thinking.properties,
  required: agentCapabilitiesV2Schema.properties.capabilities.properties.thinking.required,
  additionalProperties:
    agentCapabilitiesV2Schema.properties.capabilities.properties.thinking.additionalProperties,
} as const;

const agentCapabilitiesV2ResponseSchema = {
  type: agentCapabilitiesV2Schema.type,
  properties: {
    protocolVersion: agentCapabilitiesV2Schema.properties.protocolVersion,
    toolCatalogVersion: agentCapabilitiesV2Schema.properties.toolCatalogVersion,
    capabilities: {
      type: agentCapabilitiesV2Schema.properties.capabilities.type,
      properties: {
        rawReasoning: agentCapabilitiesV2Schema.properties.capabilities.properties.rawReasoning,
        thinking: agentThinkingCapabilityResponseSchema,
      },
      additionalProperties: agentCapabilitiesV2Schema.properties.capabilities.additionalProperties,
    },
  },
  required: agentCapabilitiesV2Schema.required,
  additionalProperties: agentCapabilitiesV2Schema.additionalProperties,
} as const;

type JsonSchemaObject = Record<string, unknown>;
type RouteValidatorCompiler = FastifySchemaCompiler<JsonSchemaObject>;
type RouteValidator = ReturnType<RouteValidatorCompiler>;

let defaultFastifyValidatorCompiler: RouteValidatorCompiler | undefined;
let defaultFastifyValidatorCompilerPromise: Promise<RouteValidatorCompiler> | undefined;

async function loadDefaultFastifyValidatorCompiler(): Promise<RouteValidatorCompiler> {
  if (defaultFastifyValidatorCompiler) return defaultFastifyValidatorCompiler;
  defaultFastifyValidatorCompilerPromise ??= (async () => {
    const template = Fastify({ logger: false });
    template.post("/", { schema: { body: { type: "object" } } }, async () => ({
      ok: true as const,
    }));
    await template.ready();
    const compiler = template.validatorCompiler as RouteValidatorCompiler | undefined;
    await template.close();
    if (!compiler) {
      throw new Error("Fastify did not initialize its default validator compiler.");
    }
    defaultFastifyValidatorCompiler = compiler;
    return compiler;
  })();
  return defaultFastifyValidatorCompilerPromise;
}

const commandBranchesByType = new Map<string, (typeof agentCommandSchema.anyOf)[number]>(
  agentCommandSchema.anyOf.map((branch) => [branch.properties.commandType.const, branch]),
);
const cachedSchemaValidators = new Map<string, RouteValidator>();
const cachedSimpleValidators = new WeakMap<object, Map<string, RouteValidator>>();

function compileCachedCommandBranch(
  compiler: RouteValidatorCompiler,
  protocolVersion: typeof AGENT_PROTOCOL_V1 | typeof AGENT_PROTOCOL_V2,
  commandType: string,
  method: string,
  url: string,
): RouteValidator | undefined {
  const branch = commandBranchesByType.get(commandType);
  if (!branch) return undefined;
  const cacheKey = `${protocolVersion}:${commandType}`;
  let compiled = cachedSchemaValidators.get(cacheKey);
  if (!compiled) {
    compiled = compiler({
      schema: {
        allOf: [
          branch,
          {
            type: "object",
            properties: { protocolVersion: { const: protocolVersion } },
            required: ["protocolVersion"],
          },
        ],
      },
      method,
      url,
      httpPart: "body",
    });
    cachedSchemaValidators.set(cacheKey, compiled);
  }
  return compiled;
}

function compileCachedCommandEnvelope(
  compiler: RouteValidatorCompiler,
  protocolVersion: typeof AGENT_PROTOCOL_V1 | typeof AGENT_PROTOCOL_V2,
  method: string,
  url: string,
): RouteValidator {
  const cacheKey = `${protocolVersion}:__envelope__`;
  let compiled = cachedSchemaValidators.get(cacheKey);
  if (!compiled) {
    compiled = compiler({
      schema: {
        type: "object",
        properties: {
          protocolVersion: { const: protocolVersion },
          commandType: { enum: [...commandBranchesByType.keys()] },
        },
        required: ["protocolVersion", "commandType"],
      },
      method,
      url,
      httpPart: "body",
    });
    cachedSchemaValidators.set(cacheKey, compiled);
  }
  return compiled;
}

function requireDefaultFastifyValidatorCompiler(): RouteValidatorCompiler {
  if (!defaultFastifyValidatorCompiler) {
    throw new Error("Default Fastify validator compiler is not initialized.");
  }
  return defaultFastifyValidatorCompiler;
}

function createCachedCommandRouteValidator(
  protocolVersion: typeof AGENT_PROTOCOL_V1 | typeof AGENT_PROTOCOL_V2,
  method: string,
  url: string,
): RouteValidator {
  const validate: RouteValidator = (data: unknown): boolean => {
    validate.errors = undefined;
    const compiler = requireDefaultFastifyValidatorCompiler();
    const commandType =
      data && typeof data === "object" && !Array.isArray(data)
        ? (data as Record<string, unknown>).commandType
        : undefined;
    const branchValidator =
      typeof commandType === "string"
        ? compileCachedCommandBranch(compiler, protocolVersion, commandType, method, url)
        : undefined;
    const delegate =
      branchValidator ?? compileCachedCommandEnvelope(compiler, protocolVersion, method, url);
    const result = Boolean(delegate(data));
    validate.errors = delegate.errors;
    return result;
  };
  return validate;
}

function createCachedSimpleRouteValidator(
  schema: JsonSchemaObject,
  method: string,
  url: string,
  httpPart: string | undefined,
): RouteValidator {
  const partKey = httpPart ?? "";
  const validate: RouteValidator = (data: unknown): boolean => {
    validate.errors = undefined;
    const compiler = requireDefaultFastifyValidatorCompiler();
    let byPart = cachedSimpleValidators.get(schema);
    if (!byPart) {
      byPart = new Map();
      cachedSimpleValidators.set(schema, byPart);
    }
    let delegate = byPart.get(partKey);
    if (!delegate) {
      delegate = compiler({ schema, method, url, httpPart });
      byPart.set(partKey, delegate);
    }
    const result = Boolean(delegate(data));
    validate.errors = delegate.errors;
    return result;
  };
  return validate;
}

function acceptanceStatusCode(acceptance: AgentCommandAcceptance): 200 | 202 | 409 {
  if (acceptance.status === "accepted") return 202;
  if (acceptance.status === "duplicate") return 200;
  return 409;
}

export function createAgentServer(options: CreateAgentServerOptions): FastifyInstance {
  const server = Fastify({
    forceCloseConnections: false,
    logger: false,
    genReqId: createUuid,
    requestIdHeader: false,
  });
  server.setValidatorCompiler(({ schema, method, url, httpPart }) => {
    if (schema === agentCommandV1Schema) {
      return createCachedCommandRouteValidator(AGENT_PROTOCOL_V1, method, url);
    }
    if (schema === agentCommandV2Schema) {
      return createCachedCommandRouteValidator(AGENT_PROTOCOL_V2, method, url);
    }
    return createCachedSimpleRouteValidator(schema as JsonSchemaObject, method, url, httpPart);
  });
  const eventPollIntervalMs = options.eventPollIntervalMs ?? 250;
  const logger = options.logger ?? noopOperationalLogger;
  const requestStartedAt = new WeakMap<FastifyRequest, number>();
  const activeEventStreams = new Set<FastifyReply["raw"]>();
  const protocolVersion = options.conversationSettings ? AGENT_PROTOCOL_V2 : AGENT_PROTOCOL_VERSION;
  const commandSchema = options.conversationSettings ? agentCommandV2Schema : agentCommandV1Schema;
  const parseCommand = options.conversationSettings ? parseAgentCommandV2 : parseAgentCommandV1;

  server.addHook("onReady", async () => {
    await loadDefaultFastifyValidatorCompiler();
  });
  server.addHook("onRequest", async (request, reply) => {
    requestStartedAt.set(request, performance.now());
    void reply.header("x-request-id", request.id);
  });
  server.addHook("onSend", async (_request, reply, payload) => {
    if (options.health?.isLive() === false) void reply.header("connection", "close");
    return payload;
  });
  server.addHook("onResponse", async (request, reply) => {
    const startedAt = requestStartedAt.get(request) ?? performance.now();
    logger.info({
      event: "http.request.completed",
      requestId: request.id,
      method: request.method,
      route: request.routeOptions.url ?? "<unmatched>",
      statusCode: reply.statusCode,
      durationMs: Math.max(0, Math.round(performance.now() - startedAt)),
    });
  });
  server.addHook("preClose", async () => {
    for (const stream of activeEventStreams) stream.end();
    activeEventStreams.clear();
  });

  server.get(
    "/health/live",
    {
      schema: {
        response: { 200: livenessResponseSchema, 503: errorResponseSchema },
      },
    },
    async (_request, reply) => {
      if (options.health?.isLive() === false) {
        return reply.code(503).send({ error: "Process is not accepting requests." });
      }
      return { status: "live" as const };
    },
  );

  server.get(
    "/health/ready",
    {
      schema: {
        response: { 200: readinessResponseSchema, 503: readinessResponseSchema },
      },
    },
    async (_request, reply) => {
      const readiness = (await options.health?.checkReadiness()) ?? { status: "ready" as const };
      return readiness.status === "ready" ? readiness : reply.code(503).send(readiness);
    },
  );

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
  const acceptsAgentRequests = async (reply: FastifyReply): Promise<boolean> => {
    if (!options.health) return true;
    const readiness = await options.health.checkReadiness();
    if (readiness.status === "ready") return true;
    await reply.code(503).send({ error: "Agent service is not ready." });
    return false;
  };

  server.get(
    "/v1/capabilities",
    {
      schema: {
        response: options.conversationSettings
          ? {
              200: agentCapabilitiesV2ResponseSchema,
              401: errorResponseSchema,
              503: errorResponseSchema,
            }
          : {
              200: agentCapabilitiesV1Schema,
              401: errorResponseSchema,
              503: errorResponseSchema,
            },
      },
    },
    async (request, reply) => {
      if (!(await acceptsAgentRequests(reply))) return reply;
      if (!(await resolveRequestPrincipal(request, reply))) return reply;
      if (options.conversationSettings) {
        return {
          protocolVersion: AGENT_PROTOCOL_V2,
          toolCatalogVersion: AGENT_TOOL_CATALOG_VERSION,
          capabilities: {
            rawReasoning: true as const,
            thinking: {
              supportedModes: ["enabled", "disabled"] as const,
              supportedEfforts: ["low", "high", "max"] as const,
              defaultMode: options.conversationSettings.thinkingMode,
              defaultEffort: options.conversationSettings.reasoningEffort,
            },
          },
        };
      }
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
        body: commandSchema,
        response: {
          200: agentCommandAcceptanceSchema,
          202: agentCommandAcceptanceSchema,
          409: agentCommandAcceptanceSchema,
          401: errorResponseSchema,
          404: errorResponseSchema,
          503: errorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      if (!(await acceptsAgentRequests(reply))) return reply;
      const principal = await resolveRequestPrincipal(request, reply);
      if (!principal) return reply;
      try {
        const acceptance = await options.application.execute(parseCommand(request.body), principal);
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
        response: {
          401: errorResponseSchema,
          404: errorResponseSchema,
          503: errorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      if (!(await acceptsAgentRequests(reply))) return reply;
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
        "x-request-id": request.id,
      });
      activeEventStreams.add(reply.raw);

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
        activeEventStreams.delete(reply.raw);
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
            protocolVersion,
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
              protocolVersion,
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
          protocolVersion,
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
