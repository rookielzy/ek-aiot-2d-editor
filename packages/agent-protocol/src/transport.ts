import { AGENT_TOOL_CATALOG_VERSION } from "./schemas.js";
import type { AgentProtocolVersion } from "./negotiation.js";
import type {
  AgentCommand,
  AgentCommandAcceptance,
  AgentEventSubscriptionRequest,
  AgentStreamItem,
} from "./schemas.js";

export interface AgentCapabilityRequirements {
  supportedProtocolVersions: readonly AgentProtocolVersion[];
  toolCatalogVersion: typeof AGENT_TOOL_CATALOG_VERSION;
}

export interface AgentEventSubscriber {
  onItem(item: unknown): void;
  onError(error: unknown): void;
  onCaughtUp(): void;
}

export interface AgentEventSubscription {
  unsubscribe(): void;
}

export interface AgentTransport {
  negotiateCapabilities(requirements: AgentCapabilityRequirements): Promise<unknown>;
  sendCommand(command: AgentCommand): Promise<AgentCommandAcceptance>;
  subscribe(
    request: AgentEventSubscriptionRequest,
    subscriber: AgentEventSubscriber,
  ): AgentEventSubscription;
}

export type { AgentStreamItem };
