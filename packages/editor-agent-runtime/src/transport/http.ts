export function isAbortError(value: unknown): boolean {
  return (
    typeof value === "object" &&
    value !== null &&
    "name" in value &&
    (value as { name?: unknown }).name === "AbortError"
  );
}

export function hasJsonContentType(headers: Headers): boolean {
  const mediaType = headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
  return mediaType === "application/json" || mediaType?.endsWith("+json") === true;
}

export function declaredContentLengthExceeds(headers: Headers, limit: number): boolean {
  const contentLength = headers.get("content-length");
  if (contentLength === null || !/^\d+$/.test(contentLength)) return false;
  return Number(contentLength) > limit;
}
