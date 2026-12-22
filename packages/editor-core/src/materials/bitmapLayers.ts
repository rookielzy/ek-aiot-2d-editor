import type { BitmapLayer, MaterialItem } from "../types/schema";

export type BitmapCatalog = readonly {
  type: string;
  defaultVisual?: MaterialItem["defaultVisual"];
}[];

export function bitmapSource(catalog: BitmapCatalog, type: string) {
  const visual = catalog.find((m) => m.type === type)?.defaultVisual;
  return visual?.renderType === "image" ? visual.src : undefined;
}

// Material aliases can point at the same flattened image.
export function bitmapSources(
  layers: readonly BitmapLayer[],
  original: string | undefined | null,
  resolve: (type: string) => string | undefined | null,
) {
  const sources = layers.map((layer) => resolve(layer.type));
  const blade = layers.findIndex((layer) => layer.role === "blade");
  if (
    blade < 0 ||
    !sources.every((src): src is string => !!src) ||
    sources[blade] === original ||
    new Set(sources).size !== 3
  )
    return;
  return sources;
}
