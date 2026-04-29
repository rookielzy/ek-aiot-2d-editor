export const MATERIAL_DND_MIME_TYPE = "application/x-ek-editor-material";

export function setMaterialDragPayload(params: {
  dataTransfer: DataTransfer;
  materialType: string;
}): void {
  params.dataTransfer.setData(MATERIAL_DND_MIME_TYPE, params.materialType);
  params.dataTransfer.setData("text/plain", params.materialType);
  params.dataTransfer.effectAllowed = "copy";
}

export function getMaterialDragPayload(
  dataTransfer: DataTransfer,
): { materialType: string } | null {
  const raw = dataTransfer.getData(MATERIAL_DND_MIME_TYPE);
  const materialType = raw.trim();
  if (!materialType) return null;
  return { materialType };
}
