function toFilenameTimestamp(now: Date): string {
  return now.toISOString().replace(/[:]/g, "-");
}

export function buildExportFilename(now = new Date()): string {
  return `ek-aiot-2d-editor.schema1.${toFilenameTimestamp(now)}.json`;
}

export function buildPngFilename(now = new Date()): string {
  return `ek-aiot-2d-editor.${toFilenameTimestamp(now)}.png`;
}
