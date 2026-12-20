import { supportsBodyTransform, supportsStyleRules, type TransformEffect } from "../types/schema";
import { fallbackRenderTypeForNodeType } from "../utils/render";
import { ROTATION_FEEDBACK_LABELS } from "./rotation";

type Labels = typeof ROTATION_FEEDBACK_LABELS.zh;
export type MotionChoice =
  | TransformEffect["kind"]
  | "pulse"
  | "rotation"
  | "indicator"
  | "styles"
  | "blank"
  | "flow";
export type MotionRequest = { nodeId: string; propertyId?: string };
export type MotionStart = { choice: MotionChoice; propertyId?: string };
export function motionAvailable(type: string, materials: readonly { type: string }[]) {
  return (
    type === "pipe_path" ||
    (supportsBodyTransform(type) &&
      (!!fallbackRenderTypeForNodeType(type) || materials.some((m) => m.type === type)))
  );
}
export function motionChoices(type: string, query: string, labels: Labels) {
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
  if (type === "pipe_path") group(labels.individual, "flow");
  else if (supportsBodyTransform(type)) {
    const styles = supportsStyleRules(type);
    if (type === "rect") group(labels.recommended, "indicator", "pulse");
    else group(labels.recommended, "pulse");
    const effects: MotionChoice[] = ["breathe", "move", "scale", "opacity", "turn"];
    if (type === "rect") effects.unshift("rotation");
    if (styles) effects.push("styles");
    group(labels.individual, ...effects);
    if (styles) group("", "blank");
  }
  return groups;
}

export function createMotionPicker() {
  const listeners = new Set<(start: MotionStart) => void>();
  return {
    subscribe(listener: (start: MotionStart) => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start(start: MotionStart) {
      for (const listener of listeners) listener(start);
      if (start.choice === "flow") return 'input[type="checkbox"]';
      if (start.choice === "blank" || start.choice === "styles") return '[name^="style-name-"]';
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

  function show(event: Event) {
    if (!(event instanceof CustomEvent)) return;
    const { nodeId, x, y } = event.detail as { nodeId: string; x: number; y: number };
    if (!available(nodeId)) return;
    button.dataset.target = nodeId;
    button.showPopover();
    const box = canvas.getBoundingClientRect();
    button.style.left = Math.max(box.left, Math.min(x, box.right - button.offsetWidth)) + "px";
    button.style.top = Math.max(box.top, Math.min(y, box.bottom - button.offsetHeight)) + "px";
    button.focus();
  }
  function choose() {
    button.hidePopover();
    const target = button.dataset.target;
    if (target && available(target)) open(target);
  }
  canvas.addEventListener("ek-node-context", show);
  button.addEventListener("click", choose);
  return () => {
    canvas.removeEventListener("ek-node-context", show);
    button.removeEventListener("click", choose);
  };
}
