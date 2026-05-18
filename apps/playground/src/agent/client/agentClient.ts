import type { PlaygroundAgentRequest, PlaygroundAgentResponse } from "../types";

export interface PostPlaygroundAgentRequestOptions {
  fetcher?: typeof fetch;
  endpoint?: string;
}

export async function postPlaygroundAgentRequest(
  request: PlaygroundAgentRequest,
  options: PostPlaygroundAgentRequestOptions = {},
): Promise<PlaygroundAgentResponse> {
  const fetcher = options.fetcher ?? fetch;
  const endpoint = options.endpoint ?? "/api/agent";

  try {
    const response = await fetcher(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request),
    });
    const body = (await response.json()) as PlaygroundAgentResponse;

    if (!response.ok && body.ok) {
      return {
        ok: false,
        error: {
          code: "model_error",
          message: `Agent endpoint returned HTTP ${response.status}.`,
        },
      };
    }

    return body;
  } catch {
    return {
      ok: false,
      error: {
        code: "model_error",
        message: "Unable to reach the local Agent endpoint.",
      },
    };
  }
}
