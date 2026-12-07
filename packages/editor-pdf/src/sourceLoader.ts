import {
  UnderlayRendererError,
  UnderlayRendererErrorCode,
  type UnderlaySource,
} from "@ek-aiot/2d-editor-core";

const DATA_URL_PREFIX_RE = /^data:/i;
const BASE64_PARAMETER_RE = /;base64$/i;
const PDF_HEADER_SIGNATURE = [0x25, 0x50, 0x44, 0x46, 0x2d] as const; // "%PDF-"
const PDF_HEADER_SCAN_LIMIT = 1024;

export function hasPdfHeader(bytes: Uint8Array): boolean {
  const limit = Math.min(bytes.length, PDF_HEADER_SCAN_LIMIT);
  const maxStart = limit - PDF_HEADER_SIGNATURE.length;
  for (let i = 0; i <= maxStart; i += 1) {
    let matched = true;
    for (let j = 0; j < PDF_HEADER_SIGNATURE.length; j += 1) {
      if (bytes[i + j] !== PDF_HEADER_SIGNATURE[j]) {
        matched = false;
        break;
      }
    }
    if (matched) {
      return true;
    }
  }
  return false;
}

export function createAbortError(reason?: unknown): Error {
  if (reason instanceof Error && reason.name === "AbortError") {
    return reason;
  }
  const error = new Error(
    typeof reason === "string" && reason.length > 0 ? reason : "The operation was aborted",
  );
  error.name = "AbortError";
  return error;
}

function decodeBase64ToBytes(encoded: string): Uint8Array {
  const normalized = encoded.replace(/\s+/g, "");
  try {
    const binary = globalThis.atob(normalized);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch (error) {
    throw new UnderlayRendererError(
      UnderlayRendererErrorCode.LOAD_FAILED,
      "Failed to decode base64 PDF data URL",
      { cause: error },
    );
  }
}

function decodePercentEncodedBytes(payload: string): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < payload.length; i += 1) {
    const ch = payload.charCodeAt(i);
    if (ch === 0x25) {
      const hex = payload.slice(i + 1, i + 3);
      if (hex.length !== 2 || !/^[0-9a-fA-F]{2}$/.test(hex)) {
        throw new UnderlayRendererError(
          UnderlayRendererErrorCode.LOAD_FAILED,
          "Invalid percent-encoding in PDF data URL",
        );
      }
      out.push(parseInt(hex, 16));
      i += 2;
      continue;
    }
    out.push(ch & 0xff);
  }
  return new Uint8Array(out);
}

function decodeDataUrlToBytes(url: string): Uint8Array {
  const commaIndex = url.indexOf(",");
  if (commaIndex === -1) {
    throw new UnderlayRendererError(
      UnderlayRendererErrorCode.LOAD_FAILED,
      "Malformed PDF data URL: missing data separator",
    );
  }
  const header = url.slice(5, commaIndex);
  const payload = url.slice(commaIndex + 1);
  if (BASE64_PARAMETER_RE.test(header)) {
    return decodeBase64ToBytes(payload);
  }
  return decodePercentEncodedBytes(payload);
}

export async function loadUnderlaySourceBytes(
  source: UnderlaySource,
  signal?: AbortSignal,
): Promise<Uint8Array> {
  if (signal?.aborted) {
    throw createAbortError(signal.reason);
  }

  if (source instanceof Uint8Array) {
    // Copy so PDF.js worker transfer cannot detach or mutate the caller's buffer.
    return source.slice();
  }

  if (source instanceof ArrayBuffer) {
    return new Uint8Array(source.slice(0));
  }

  if (typeof source !== "string") {
    throw new UnderlayRendererError(
      UnderlayRendererErrorCode.LOAD_FAILED,
      "Unsupported underlay PDF source",
    );
  }

  const trimmed = source.trim();
  if (trimmed.length === 0) {
    throw new UnderlayRendererError(
      UnderlayRendererErrorCode.LOAD_FAILED,
      "Underlay PDF source URL is empty",
    );
  }

  if (DATA_URL_PREFIX_RE.test(trimmed)) {
    return decodeDataUrlToBytes(trimmed);
  }

  if (typeof globalThis.fetch !== "function") {
    throw new UnderlayRendererError(
      UnderlayRendererErrorCode.LOAD_FAILED,
      "Fetch API is not available to load PDF underlay URL",
    );
  }

  let response: Response;
  try {
    response = await globalThis.fetch(trimmed, { signal });
  } catch (error) {
    if (signal?.aborted) {
      throw createAbortError(signal.reason);
    }
    throw new UnderlayRendererError(
      UnderlayRendererErrorCode.LOAD_FAILED,
      "Failed to load PDF underlay",
      { cause: error },
    );
  }

  if (!response.ok) {
    throw new UnderlayRendererError(
      UnderlayRendererErrorCode.LOAD_FAILED,
      `Failed to load PDF underlay (HTTP ${response.status})`,
    );
  }

  try {
    const buffer = await response.arrayBuffer();
    if (signal?.aborted) {
      throw createAbortError(signal.reason);
    }
    return new Uint8Array(buffer);
  } catch (error) {
    if (signal?.aborted) {
      throw createAbortError(signal.reason);
    }
    throw new UnderlayRendererError(
      UnderlayRendererErrorCode.LOAD_FAILED,
      "Failed to read PDF underlay response body",
      { cause: error },
    );
  }
}
