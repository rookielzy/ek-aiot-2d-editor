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
export function liquidPartsError(parts: unknown): string | null {
  if (
    !isPlainRecord(parts) ||
    Object.keys(parts).some((key) => !liquidPartIds.some((id) => id === key))
  )
    return "parts";
  const edges = new Map<string, string>();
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
      return id;
    if (p.kind === "part") edges.set(id, p.data);
  }
  for (const id of liquidPartIds) {
    const chain: string[] = [];
    let current: string | undefined = id;
    while (current) {
      if (chain.includes(current))
        return [...chain.slice(chain.indexOf(current)), current].join(" → ");
      chain.push(current);
      current = edges.get(current);
    }
  }
  return null;
}

export function liquidEditor(parts: LiquidParts, en: boolean) {
  const names = en
    ? { wave: "Liquid", glass: "Glass", ticks: "Ticks" }
    : { wave: "液体与波浪", glass: "玻璃", ticks: "刻度" };
  const kinds = en
    ? {
        none: "No mask",
        rect: "Rectangle",
        circle: "Circle",
        polygon: "Polygon",
        path: "SVG path",
        part: "Part",
      }
    : {
        none: "无遮罩",
        rect: "矩形",
        circle: "圆形",
        polygon: "多边形",
        path: "SVG 路径",
        part: "部件",
      };
  const hints = {
    none: "",
    rect: en ? "x y width height" : "x y 宽 高",
    circle: en ? "cx cy radius (% of short side)" : "圆心 x y 半径（短边 %）",
    polygon: en ? "x y pairs" : "顶点 x y 坐标对",
    path: "SVG d",
    part: en ? "Source" : "来源",
  };
  const error = liquidPartsError(parts);
  return {
    title: en ? "Local masks · 0–100" : "局部遮罩 · 0–100",
    hide: en ? "Hide" : "隐藏",
    error:
      error &&
      (en ? "Check mask · " : "检查遮罩 · ") +
        error
          .split(" → ")
          .map((k) => names[k as LiquidPart] ?? k)
          .join(" → "),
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
