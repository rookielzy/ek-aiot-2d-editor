import type {
  AgentCapabilities,
  AgentCommand,
  AgentCommandAcceptance,
  AgentEventSubscriptionRequest,
  AgentStreamItem,
} from "./schemas.js";

export type AgentCapabilityRequirements = AgentCapabilities;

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
