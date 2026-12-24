import { airStationFrames, createAirStationDocument, formatAirStationSummary } from "./airStation";
import type { DemoCaseDefinition } from "./demoControls";
import { createStationDocument, stationFrames } from "./station";

export const demoCases: Record<"station" | "air", DemoCaseDefinition> = {
  station: {
    id: "station",
    title: { zh: "智慧冷站 · 模拟", en: "Cooling station · Simulation" },
    createDocument: createStationDocument,
    frames: stationFrames,
    defaultFrame: "running",
    formatOutput: (values) =>
      `${values["meter:flow"] ?? "—"} m³/h · ${values["valve:opening"] ?? "—"}%`,
  },
  air: {
    id: "air",
    title: { zh: "空压机站 · 模拟", en: "Air compressor station · Simulation" },
    createDocument: createAirStationDocument,
    frames: airStationFrames,
    defaultFrame: "loaded",
    formatOutput: formatAirStationSummary,
  },
};

export function getDemoCase(id: string | null): DemoCaseDefinition | undefined {
  if (id === "station" || id === "air") return demoCases[id];
  return undefined;
}
