export function buildExportFilename(): string {
  const timestamp = new Date().toISOString().replace(/[:]/g, "-");
  return `ek-aiot-2d-editor.schema1.${timestamp}.json`;
}

export function buildPngFilename(): string {
  const timestamp = new Date().toISOString().replace(/[:]/g, "-");
  return `ek-aiot-2d-editor.${timestamp}.png`;
}
