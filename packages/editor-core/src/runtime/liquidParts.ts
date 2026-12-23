import type { LiquidPart, LiquidParts } from "../types/schema";
import { SVGPathData } from "svg-pathdata";
import { isPlainRecord } from "../data-sources/json";

export const liquidPartIds = ["wave", "ticks", "glass"] as const;
export const clipDefaults = {
  none: "",
  rect: "10 5 80 90",
  circle: "50 50 45",
  polygon: "25 5 75 5 95 95 5 95",
  path: "M10 20 Q50 0 90 20 V90 H10 Z",
  part: "wave",
};
export function coordinates(data: string) {
  return data.trim().split(/[ ,]+/).map(Number);
}
export function curves(data: string) {
  return new SVGPathData(data).toAbs().normalizeHVZ().normalizeST().qtToC().aToC().commands;
}
function valid(kind: string, data: string) {
  if (data.length > 8192) return false;
  if (kind === "none") return data === "";
  if (kind === "part") return liquidPartIds.some((id) => id === data);
  if (kind === "path") {
    try {
      const commands = curves(data);
      return (
        commands[0]?.type === SVGPathData.MOVE_TO &&
        commands.length >= 2 &&
        commands.every((c) =>
          Object.values(c).every((n) => typeof n !== "number" || Math.abs(n) <= 100000),
        )
      );
    } catch {
      return false;
    }
  }
  const values = coordinates(data);
  if (!values.every((n) => n >= 0 && n <= 100)) return false;
  const [x = 0, y = 0, w = 0, h = 0] = values;
  if (kind === "rect") return values.length === 4 && w > 0 && h > 0 && x + w <= 100 && y + h <= 100;
  if (kind === "circle") return values.length === 3 && w > 0;
  return kind === "polygon" && values.length >= 6 && values.length % 2 === 0;
}
export function liquidPartsError(parts: unknown): LiquidPart[] | null {
  if (
    !isPlainRecord(parts) ||
    Object.keys(parts).some((key) => !liquidPartIds.some((id) => id === key))
  )
    return [];
  const edges = new Map<LiquidPart, LiquidPart>();
  for (const id of liquidPartIds) {
    const p = parts[id];
    if (p === undefined) continue;
    if (
      !isPlainRecord(p) ||
      Object.keys(p).some((k) => !["kind", "data", "hidden"].includes(k)) ||
      typeof p.kind !== "string" ||
      typeof p.data !== "string" ||
      (p.hidden !== undefined && typeof p.hidden !== "boolean") ||
      !valid(p.kind, p.data)
    )
      return [id];
    if (p.kind === "part") edges.set(id, p.data as LiquidPart);
  }
  for (const id of liquidPartIds) {
    const chain: LiquidPart[] = [];
    let current: LiquidPart | undefined = id;
    while (current) {
      if (chain.includes(current)) return [...chain.slice(chain.indexOf(current)), current];
      chain.push(current);
      current = edges.get(current);
    }
  }
  return null;
}

export function liquidEditor(
  parts: LiquidParts,
  labels: typeof import("./rotation").ROTATION_FEEDBACK_LABELS.zh,
) {
  const names = { wave: labels.clipWave, glass: labels.clipGlass, ticks: labels.clipTicks };
  const kinds = {
    none: labels.clipNone,
    rect: labels.clipRect,
    circle: labels.clipCircle,
    polygon: labels.clipPolygon,
    path: labels.clipPath,
    part: labels.clipPart,
  };
  const hints = {
    none: "",
    rect: labels.clipBox,
    circle: labels.clipRadius,
    polygon: labels.clipPoints,
    path: "SVG d",
    part: labels.clipSource,
  };
  const error = liquidPartsError(parts);
  return {
    title: labels.clipTitle,
    hide: labels.clipHide,
    error: error && labels.clipError + " · " + error.map((k) => names[k]).join(" → "),
    kinds,
    names,
    rows: liquidPartIds.map((id) => {
      const part = parts[id] ?? { kind: "none", data: "" };
      function update(next: typeof part) {
        const copy = { ...parts };
        if (next.kind === "none" && !next.hidden) delete copy[id];
        else copy[id] = next;
        return copy;
      }
      return {
        id,
        ...part,
        hint: hints[part.kind],
        select(value: string) {
          const kind = value as keyof typeof clipDefaults;
          return update({
            ...part,
            kind,
            data: kind === "part" && id === "wave" ? "glass" : clipDefaults[kind],
          });
        },
        change: (data: string) => update({ ...part, data }),
        toggle: () => update({ ...part, hidden: !part.hidden }),
      };
    }),
  };
}
