import { hasControlChars } from "../data-sources/json";
import type { DeepReadonly } from "../commands/types";
export type SvgPartChange = SvgPart | null | "inherit";
export function cloneSvgPart(part: DeepReadonly<SvgPart>): SvgPart {
  return { ...part, layers: [...part.layers] };
}
export type SvgPart = {
  sourceKey: string;
  partId: string;
  version: string;
  layers: number[];
  name: string;
  pivotX: number;
  pivotY: number;
  rpm: number;
  direction: "clockwise" | "counterclockwise";
  propertyId: string;
  effect: "rotation" | "static";
  initial: "stopped" | "pending";
};

export function validSvgPart(value: unknown): value is SvgPart {
  if (!value || typeof value !== "object") return false;
  const part = value as Partial<SvgPart>;
  const text = (s?: string) => typeof s === "string" && !!s.trim() && s.length <= 256;
  const valid = (n?: number) => typeof n === "number" && Math.abs(n) <= Number.MAX_SAFE_INTEGER;
  return (
    Object.keys(part).length === 12 &&
    text(part.sourceKey) &&
    text(part.name) &&
    text(part.partId) &&
    text(part.version) &&
    Array.isArray(part.layers) &&
    part.layers.length > 0 &&
    part.layers.length <= 2048 &&
    part.layers.every((i: number) => Number.isInteger(i) && i >= 0 && i < 2048) &&
    new Set(part.layers).size === part.layers.length &&
    valid(part.pivotX) &&
    valid(part.pivotY) &&
    valid(part.rpm) &&
    part.rpm! >= 0 &&
    (part.direction === "clockwise" || part.direction === "counterclockwise") &&
    typeof part.propertyId === "string" &&
    part.propertyId.length <= 256 &&
    part.propertyId === part.propertyId.trim() &&
    !hasControlChars(part.propertyId) &&
    (part.effect === "rotation" || part.effect === "static") &&
    (part.initial === "stopped" || part.initial === "pending")
  );
}

// A change detector for the canonical artwork, never used as an authorization check.
export function artworkKey(preview: string) {
  let a = 0,
    b = 0;
  for (let i = 0; i < preview.length; i++) {
    a = (Math.imul(a, 31) + preview.charCodeAt(i)) | 0;
    b = (Math.imul(b, 131) + preview.charCodeAt(i)) | 0;
  }
  return [preview.length, a, b].join(".");
}

export function pendingRotation(
  part: DeepReadonly<SvgPart>,
): import("../types/schema").RotationRule | undefined {
  if (part.initial !== "pending" || part.effect !== "rotation") return;
  const { partId, version, rpm, direction, pivotX, pivotY, propertyId } = part;
  return {
    enabled: false,
    rpm,
    direction,
    pivotX,
    pivotY,
    target: { kind: "impeller", partId, version },
    feedback: propertyId ? { propertyId } : {},
  };
}
