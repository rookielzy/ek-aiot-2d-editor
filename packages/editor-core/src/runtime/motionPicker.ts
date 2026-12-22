import { mechanicalKinds } from "./mechanical";
import type { Mechanical } from "../types/schema";
import { fillKinds } from "./rangeFill";
import { supportsTrace } from "./pathEffects";
import { transformFields } from "./bodyTransformForm";
import type { MaterialItem, RotationRule, RotationFeedback } from "../types/schema";
import {
  supportsDeviceStates,
  supportsBodyTransform,
  supportsStyleRules,
  type TransformEffect,
} from "../types/schema";
import { fallbackRenderTypeForNodeType } from "../utils/render";
import { ROTATION_FEEDBACK_LABELS } from "./rotation";

export function rotorLabels(
  type?: string,
  target?: RotationRule["target"],
  part?: MaterialItem["impeller"],
) {
  if (target?.kind === "valve")
    return {
      preset: target.mode === "limits" ? "valveLimits" : "valvePercent",
      restore: "restoreValve",
    } as const;
  if (part?.bitmap) return { preset: "bitmapRotation", restore: "restorePart" } as const;
  if (part?.svg) return { preset: "svgRotation", restore: "restoreSvg" } as const;
  return type === "cooling_tower"
    ? ({ preset: "tower", restore: "restoreTower" } as const)
    : ({ preset: "pump", restore: "restorePump" } as const);
}

type Labels = typeof ROTATION_FEEDBACK_LABELS.zh;
export type MotionChoice =
  | Mechanical["kind"]
  | TransformEffect["kind"]
  | "valvePercent"
  | "valveLimits"
  | "bitmapRotation"
  | "svgRotation"
  | "tower"
  | "pump"
  | "marker"
  | "pulse"
  | "rotation"
  | "indicator"
  | "deviceStates"
  | "signalStates"
  | "styles"
  | "blank"
  | "meter"
  | "rangeFill"
  | "pressure"
  | "emphasis"
  | "trace"
  | "flow";
export type MotionRequest = { locate?: boolean; nodeId: string; propertyId?: string };
type MotionStart =
  | { mechanical: Mechanical["kind"]; field: string | undefined }
  | { deviceStates: true }
  | { transform: ReturnType<typeof transformFields> }
  | { propertyId: string; blank: boolean };
export function motionAvailable(type: string, materials: readonly { type: string }[]) {
  return (
    type === "pipe_path" ||
    type === "connection_route" ||
    (supportsBodyTransform(type) &&
      (!!fallbackRenderTypeForNodeType(type) || materials.some((m) => m.type === type)))
  );
}
export function motionChoices(
  type: string,
  query: string,
  labels: Labels,
  part?: MaterialItem["impeller"],
  valve?: MaterialItem["valveHandle"],
) {
  const needle = query.trim().toLocaleLowerCase();
  const groups: { title: string; items: MotionChoice[] }[] = [];
  function group(title: string, ...items: MotionChoice[]) {
    const matches = items.filter((key) =>
      [labels, ROTATION_FEEDBACK_LABELS.zh, ROTATION_FEEDBACK_LABELS.en].some((l) =>
        l[key].toLocaleLowerCase().includes(needle),
      ),
    );
    if (matches.length) groups.push({ title, items: matches });
  }
  if (type === "pipe_path" || type === "connection_route")
    group(labels.individual, "flow", "trace");
  else if (supportsBodyTransform(type)) {
    const styles = supportsStyleRules(type);
    if (type === "rect") group(labels.recommended, "indicator", "pulse");
    else if (type === "chiller") group(labels.recommended, "deviceStates", "marker", "pulse");
    else if (supportsDeviceStates(type))
      group(labels.recommended, "signalStates", "marker", "pulse");
    else if (valve) group(labels.recommended, "valvePercent", "valveLimits", "marker", "pulse");
    else if (part)
      group(labels.recommended, rotorLabels(type, undefined, part).preset, "marker", "pulse");
    else group(labels.recommended, "marker", "pulse");
    const effects: MotionChoice[] = ["breathe", "move", "scale", "opacity", "turn"];
    if (type === "rect") effects.unshift("rotation");
    if (fillKinds(type).length)
      effects.push(
        fillKinds(type)[0] === "meter"
          ? "meter"
          : type === "air_receiver_tank"
            ? "pressure"
            : "rangeFill",
      );
    effects.push(...mechanicalKinds(type), "emphasis");
    if (supportsTrace(type)) effects.push("trace");
    if (styles) effects.push("styles");
    group(labels.individual, ...effects);
    if (styles) group("", "blank");
  }
  return groups;
}

export function pumpPreset(
  part: MaterialItem["impeller"],
  feedback?: RotationFeedback,
): RotationRule {
  return {
    enabled: true,
    direction: part?.direction ?? "clockwise",
    rpm: part?.rpm ?? 30,
    pivotX: part?.pivotX ?? 50,
    pivotY: part?.pivotY ?? 50,
    target: part
      ? { kind: "impeller", partId: part.partId, version: part.version }
      : { kind: "marker" },
    feedback: { ...(feedback ?? part?.feedback) },
  };
}

export function createMotionPicker(
  open: (
    nodeId: string,
    saved?: import("../commands/types").DeepReadonly<RotationRule>,
    feedback?: RotationFeedback,
    preset?: RotationRule,
  ) => void,
) {
  const listeners = new Set<(start: MotionStart) => void>();
  return {
    subscribe(listener: (start: MotionStart) => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start(
      choice: MotionChoice,
      nodeId: string,
      saved?: import("../commands/types").DeepReadonly<RotationRule>,
      propertyId?: string,
      part?: MaterialItem["impeller"],
      valve?: MaterialItem["valveHandle"],
    ) {
      if (choice === "valveLimits" || choice === "valvePercent") {
        if (!valve) return;
        const mode = choice === "valveLimits" ? "limits" : "percent";
        open(nodeId, saved, undefined, {
          enabled: true,
          direction: "clockwise",
          rpm: 0,
          pivotX: valve.pivotX,
          pivotY: valve.pivotY,
          target: { kind: "valve", mode, partId: valve.partId, version: valve.version },
          parameter: {
            source: "linear",
            target: "angle",
            propertyId: "",
            inputStart: 0,
            inputEnd: 100,
            outputStart: 0,
            outputEnd: 90,
            followMs: mode === "limits" ? 0 : 200,
          },
        });
        return;
      }
      if (
        choice === "bitmapRotation" ||
        choice === "svgRotation" ||
        choice === "pump" ||
        choice === "tower" ||
        choice === "marker"
      ) {
        const feedback = propertyId ? { propertyId } : (saved?.feedback ?? part?.feedback);
        open(
          nodeId,
          saved,
          undefined,
          pumpPreset(choice === "marker" ? undefined : part, feedback),
        );
        return;
      }
      if (choice === "rotation" || choice === "indicator") {
        const feedback = propertyId
          ? { propertyId }
          : choice === "indicator"
            ? (saved?.feedback ?? {})
            : undefined;
        open(nodeId, saved, feedback);
        return;
      }
      if (
        choice === "swing" ||
        choice === "belt" ||
        choice === "compressor" ||
        choice === "dryer"
      ) {
        for (const listener of listeners) listener({ mechanical: choice, field: propertyId });
        return '[name="mechanicalKind"]';
      }
      if (choice === "deviceStates" || choice === "signalStates") {
        for (const listener of listeners) listener({ deviceStates: true });
        return '[name="style-name-0"]';
      }
      if (choice === "meter" || choice === "rangeFill" || choice === "pressure")
        return '[name="fillKind"]';
      if (choice === "emphasis") return '[name="emphasis"]';
      if (choice === "trace") return '[name="pathTrace"]';
      if (choice === "flow") return '[name="flowEnabled"]';
      if (choice === "styles" || choice === "blank") {
        const blank = choice === "blank";
        for (const listener of listeners)
          listener({ blank, propertyId: propertyId ?? (blank ? "" : "run") });
        return '[name^="style-name-"]';
      }
      const transform = transformFields();
      transform.kind = choice === "pulse" ? "breathe" : choice;
      if (choice === "pulse") transform.periodMs = "1200";
      for (const listener of listeners) listener({ transform });
      return '[name="transformKind"]';
    },
  };
}

/** The stage dispatches only after a right click has been distinguished from a pan. */
export function attachMotionMenu(
  button: HTMLButtonElement,
  available: (id: string) => boolean,
  open: (id: string) => void,
) {
  const canvas = button.closest("main")!;
  const native = typeof button.showPopover === "function";
  if (!native) button.hidden = true;
  function dismiss() {
    if (native) button.hidePopover();
    else button.hidden = true;
  }
  function escape(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.stopPropagation();
      dismiss();
      canvas.closest<HTMLElement>(".ek-shell")?.focus();
    }
  }

  function show(event: Event) {
    if (!(event instanceof CustomEvent)) return;
    const { nodeId, x, y } = event.detail as { nodeId: string; x: number; y: number };
    if (!available(nodeId)) return;
    button.dataset.target = nodeId;
    if (native) button.showPopover();
    else button.hidden = false;
    const box = canvas.getBoundingClientRect();
    button.style.left = Math.max(box.left, Math.min(x, box.right - button.offsetWidth)) + "px";
    button.style.top = Math.max(box.top, Math.min(y, box.bottom - button.offsetHeight)) + "px";
    button.focus();
  }
  function choose() {
    dismiss();
    const target = button.dataset.target;
    if (target && available(target)) open(target);
  }
  canvas.addEventListener("ek-node-context", show);
  button.addEventListener("click", choose);
  button.addEventListener("keydown", escape);
  if (!native) button.addEventListener("blur", dismiss);
  return () => {
    canvas.removeEventListener("ek-node-context", show);
    button.removeEventListener("click", choose);
    button.removeEventListener("keydown", escape);
    button.removeEventListener("blur", dismiss);
  };
}
