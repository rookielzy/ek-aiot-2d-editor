import type { DeepReadonly } from "../commands/types";
import type { MaterialItem, NodeInstance } from "../types/schema";
import { cloneSvgPart, type SvgPart } from "../materials/svgPart";
import { editableSvg, resolveImpeller, svgLayers } from "../materials/svgImport";

export type SvgPartEditableDraft = NonNullable<ReturnType<typeof editableSvg>>;

export type SvgPartDraft = SvgPart;

export interface SvgPartRepairStatus {
  readonly repairNeeded: boolean;
  readonly targetPartId?: string;
  readonly targetVersion?: string;
  readonly hasExistingRotation: boolean;
  readonly hasCurrentPart: boolean;
  readonly canRestoreCatalog: boolean;
}

export interface SvgPartStackSegment {
  readonly index: number;
  readonly role: "before" | "rotor" | "between" | "after";
  readonly rotating: boolean;
  readonly src: string;
}

export type SvgPartValidationResult =
  | {
      readonly ok: true;
      readonly part: SvgPart;
      readonly impeller: NonNullable<MaterialItem["impeller"]>;
      readonly stacks: readonly SvgPartStackSegment[];
    }
  | {
      readonly ok: false;
      readonly code: "max_stacks" | "invalid_part";
    };

export type SvgPartJsonImportResult =
  | {
      readonly ok: true;
      readonly draft: SvgPartDraft;
    }
  | {
      readonly ok: false;
      readonly code: "invalid_json";
    };

export function inspectSvgPartRepairStatus(
  node: DeepReadonly<NodeInstance>,
  material: DeepReadonly<MaterialItem> | undefined,
): SvgPartRepairStatus {
  const target = node.motion?.rotation?.target;
  const current = node.svgPart === undefined ? material?.impeller?.svg?.definition : node.svgPart;
  const actual = resolveImpeller(node, material);
  const repairNeeded = Boolean(
    target?.kind === "impeller" &&
    (target.partId !== actual?.partId || target.version !== actual.version),
  );
  return {
    repairNeeded,
    ...(repairNeeded && target?.kind === "impeller"
      ? { targetPartId: target.partId, targetVersion: target.version }
      : {}),
    hasExistingRotation: Boolean(node.motion?.rotation),
    hasCurrentPart: Boolean(current || actual),
    canRestoreCatalog: node.svgPart !== undefined,
  };
}

export function decodeSvgPreviewMarkup(previewDataUrl: string): string {
  const commaIndex = previewDataUrl.indexOf(",");
  if (commaIndex < 0) return "";
  try {
    return decodeURIComponent(previewDataUrl.slice(commaIndex + 1));
  } catch {
    return "";
  }
}

export function describeSvgPartStacks(
  svg: NonNullable<NonNullable<MaterialItem["impeller"]>["svg"]>,
): SvgPartStackSegment[] {
  const layers = svgLayers(svg);
  const lastIndex = layers.length - 1;
  return layers.map((layer, index) => {
    let role: SvgPartStackSegment["role"];
    if (index === 0) role = "before";
    else if (index === lastIndex) role = "after";
    else if (layer.rotating) role = "rotor";
    else role = "between";
    return {
      index,
      role,
      rotating: layer.rotating,
      src: layer.src,
    };
  });
}

export function createInitialSvgPartDraft(
  draft: SvgPartEditableDraft,
  node: DeepReadonly<NodeInstance>,
  material: DeepReadonly<MaterialItem> | undefined,
  defaultName: string,
): SvgPartDraft {
  const repair = inspectSvgPartRepairStatus(node, material);
  const identity = draft.define([0], defaultName);
  const base: SvgPartDraft = {
    ...identity,
    layers: [],
    ...(repair.repairNeeded && repair.targetPartId && repair.targetVersion
      ? { partId: repair.targetPartId, version: repair.targetVersion }
      : {}),
  };
  const current = node.svgPart === undefined ? material?.impeller?.svg?.definition : node.svgPart;
  if (!current) return base;
  try {
    const imported = draft.importPart(JSON.stringify(current));
    return {
      ...cloneSvgPart(imported),
      ...(repair.repairNeeded && repair.targetPartId && repair.targetVersion
        ? { partId: repair.targetPartId, version: repair.targetVersion }
        : {}),
    };
  } catch {
    return base;
  }
}

export function toggleSvgPartLayer(layers: readonly number[], layerIndex: number): number[] {
  const exists = layers.includes(layerIndex);
  if (exists) {
    return layers.filter((value) => value !== layerIndex);
  }
  return [...layers, layerIndex].sort((a, b) => a - b);
}

export function snapSvgPivotPercent(offsetPx: number, sizePx: number): number {
  if (!(sizePx > 0)) return 50;
  const pct = (offsetPx * 100) / sizePx;
  const snapped = [0, 50, 100].find((value) => Math.abs(value - pct) * sizePx < 500);
  return snapped ?? Number(pct.toFixed(2));
}

export function validateSvgPartDraft(
  draft: SvgPartEditableDraft,
  input: DeepReadonly<SvgPartDraft>,
): SvgPartValidationResult {
  const part: SvgPart = {
    ...cloneSvgPart(input),
    name: input.name.trim(),
    propertyId: input.propertyId.trim(),
    direction: input.direction === "clockwise" ? "clockwise" : "counterclockwise",
    effect: input.effect === "static" ? "static" : "rotation",
    initial: input.initial === "pending" ? "pending" : "stopped",
  };
  try {
    const impeller = draft.impeller(part);
    const svg = impeller.svg;
    if (!svg) return { ok: false, code: "invalid_part" };
    return {
      ok: true,
      part,
      impeller,
      stacks: describeSvgPartStacks(svg),
    };
  } catch (error) {
    if (error instanceof Error && error.message === "SVG > 8") {
      return { ok: false, code: "max_stacks" };
    }
    return { ok: false, code: "invalid_part" };
  }
}

export function parseSvgPartJsonImport(
  draft: SvgPartEditableDraft,
  rawJson: string,
  repairStatus?: Pick<SvgPartRepairStatus, "repairNeeded" | "targetPartId" | "targetVersion">,
): SvgPartJsonImportResult {
  try {
    const imported = draft.importPart(rawJson);
    draft.impeller(imported);
    return {
      ok: true,
      draft: {
        ...cloneSvgPart(imported),
        ...(repairStatus?.repairNeeded && repairStatus.targetPartId && repairStatus.targetVersion
          ? { partId: repairStatus.targetPartId, version: repairStatus.targetVersion }
          : {}),
      },
    };
  } catch {
    return { ok: false, code: "invalid_json" };
  }
}
