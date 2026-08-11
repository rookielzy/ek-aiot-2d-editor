export class AgentModelError extends Error {
  readonly code: string;
  readonly retryable: boolean;

  constructor(code: string, message: string, retryable: boolean) {
    super(message);
    this.name = "AgentModelError";
    this.code = code;
    this.retryable = retryable;
  }
}

export interface ModelRetryBackoff {
  baseDelayMs: number;
  maxDelayMs: number;
}

export function modelRetryDelay(
  error: AgentModelError,
  attemptNumber: number,
  backoff: ModelRetryBackoff,
): number | null {
  if (!error.retryable) return null;
  return Math.min(backoff.maxDelayMs, backoff.baseDelayMs * 2 ** (attemptNumber - 1));
}
