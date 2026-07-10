export const providerFailureCodes = [
  "agent_not_configured",
  "provider_aborted",
  "provider_configuration_invalid",
  "provider_invalid_response",
  "provider_invalid_tool_call",
  "provider_missing_tool_call",
  "provider_request_failed",
  "provider_response_too_large",
  "provider_timeout",
  "provider_truncated_response",
  "provider_unavailable",
] as const;

export type ProviderFailureCode = (typeof providerFailureCodes)[number];
