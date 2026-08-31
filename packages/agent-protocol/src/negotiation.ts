import {
  AGENT_PROTOCOL_V1,
  AGENT_PROTOCOL_V2,
  SUPPORTED_AGENT_PROTOCOL_VERSIONS,
  type AgentCapabilities,
  type AgentCapabilitiesV1,
  type AgentCapabilitiesV2,
} from "./schemas.js";
import { parseAgentCapabilities } from "./validation.js";

export type AgentProtocolVersion = (typeof SUPPORTED_AGENT_PROTOCOL_VERSIONS)[number];

export type AgentProtocolNegotiation =
  | {
      mode: "v1-base";
      protocolVersion: typeof AGENT_PROTOCOL_V1;
      toolCatalogVersion: AgentCapabilitiesV1["toolCatalogVersion"];
      supportsConversationSettings: false;
      serverCapabilities: AgentCapabilitiesV1;
    }
  | {
      mode: "v2-base";
      protocolVersion: typeof AGENT_PROTOCOL_V2;
      toolCatalogVersion: AgentCapabilitiesV2["toolCatalogVersion"];
      supportsConversationSettings: false;
      serverCapabilities: AgentCapabilitiesV2;
    }
  | {
      mode: "v2-thinking";
      protocolVersion: typeof AGENT_PROTOCOL_V2;
      toolCatalogVersion: AgentCapabilitiesV2["toolCatalogVersion"];
      supportsConversationSettings: true;
      serverCapabilities: AgentCapabilitiesV2 & {
        capabilities: AgentCapabilitiesV2["capabilities"] & {
          thinking: NonNullable<AgentCapabilitiesV2["capabilities"]["thinking"]>;
        };
      };
    };

type AgentCapabilitiesV2WithThinking = Extract<
  AgentProtocolNegotiation,
  { mode: "v2-thinking" }
>["serverCapabilities"];

function supportsProtocolVersion(
  supportedVersions: readonly AgentProtocolVersion[],
  version: AgentProtocolVersion,
): boolean {
  return supportedVersions.some((supportedVersion) => supportedVersion === version);
}

function hasThinkingCapability(
  serverCapabilities: AgentCapabilitiesV2,
): serverCapabilities is AgentCapabilitiesV2WithThinking {
  return serverCapabilities.capabilities.thinking !== undefined;
}

export function negotiateAgentProtocol(
  value: unknown,
  supportedVersions: readonly AgentProtocolVersion[] = SUPPORTED_AGENT_PROTOCOL_VERSIONS,
): AgentProtocolNegotiation {
  const serverCapabilities: AgentCapabilities = parseAgentCapabilities(value);
  if (!supportsProtocolVersion(supportedVersions, serverCapabilities.protocolVersion)) {
    throw new Error(
      `Client does not support Agent protocol v${serverCapabilities.protocolVersion}.`,
    );
  }

  if (serverCapabilities.protocolVersion === AGENT_PROTOCOL_V1) {
    return {
      mode: "v1-base",
      protocolVersion: AGENT_PROTOCOL_V1,
      toolCatalogVersion: serverCapabilities.toolCatalogVersion,
      supportsConversationSettings: false,
      serverCapabilities,
    };
  }

  if (!hasThinkingCapability(serverCapabilities)) {
    return {
      mode: "v2-base",
      protocolVersion: AGENT_PROTOCOL_V2,
      toolCatalogVersion: serverCapabilities.toolCatalogVersion,
      supportsConversationSettings: false,
      serverCapabilities,
    };
  }

  return {
    mode: "v2-thinking",
    protocolVersion: AGENT_PROTOCOL_V2,
    toolCatalogVersion: serverCapabilities.toolCatalogVersion,
    supportsConversationSettings: true,
    serverCapabilities,
  };
}
