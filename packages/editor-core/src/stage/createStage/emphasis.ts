import { transformEffects } from "../../runtime/bodyTransform";
import Konva from "konva";
import type { Emphasis, NodeInstance } from "../../types/schema";
import type { NodeRenderRef, StageUiMessages } from "../types";
import type { HostAlarms } from "./publicTypes";
import { ROTATION_FEEDBACK_LABELS } from "../../runtime/rotation";
import { badge } from "./rotationPlayback";

class Marker extends Konva.Text {
  override getClientRect(options: Parameters<Konva.Text["getClientRect"]>[0] = {}) {
    if (options.relativeTo === this.getParent()) return { x: 0, y: 0, width: 0, height: 0 };
    return super.getClientRect(options);
  }
}
function paint(marker: Marker, rule: Emphasis, cycles: number) {
  const phase = cycles % 1;
  const wave = Math.sin(phase * Math.PI * 2);
  switch (rule.kind) {
    case "shake": {
      const angle =
        rule.direction === "vertical"
          ? Math.PI / 2
          : rule.direction === "horizontal"
            ? 0
            : Math.floor(cycles) * 2.4 + 0.7;
      marker.position({
        x: wave * rule.amplitude * Math.cos(angle),
        y: -24 + wave * rule.amplitude * Math.sin(angle),
      });
      break;
    }
    case "blink":
      if (rule.mode === "visibility") marker.visible(phase < 0.5);
      else marker.fill(phase < 0.5 ? rule.color : "#ffffff");
      break;
    case "glow":
      marker.shadowColor(rule.color);
      marker.shadowBlur(rule.radius);
      marker.shadowOpacity((rule.intensity * (1 - Math.cos(phase * Math.PI * 2))) / 2);
  }
}

export function createEmphasisPlayback(rate: (id: string) => number) {
  const overlays: Konva.Node[] = [];
  let current:
    | { marker: Marker; rule: Emphasis; speed: number; cycles: number; id: string }
    | undefined;
  function clear() {
    for (const overlay of overlays) overlay.destroy();
    overlays.length = 0;
    current = undefined;
  }
  function sync(
    nodes: Map<string, NodeInstance>,
    renders: Map<string, NodeRenderRef>,
    messages: StageUiMessages,
    process: boolean,
    alarms: HostAlarms | undefined,
  ) {
    const previous = current;
    clear();
    const labels = messages.rotationFeedback ?? ROTATION_FEEDBACK_LABELS.zh;
    // One shared allowance for the entire scene. Never accelerate above the authored frequency.
    let single = process;
    let seen = false;
    for (const node of nodes.values()) {
      if (!single) break;
      if (!node.visual.visible) continue;
      const { emphasis, transform } = node.motion ?? {};
      if (
        (emphasis && seen) ||
        transformEffects(transform).some(
          (effect) => effect.enabled && (effect.kind === "opacity" || effect.kind === "breathe"),
        )
      )
        single = false;
      if (emphasis) seen = true;
    }
    for (const [id, node] of nodes) {
      const render = renders.get(id);
      if (!render || !node.visual.visible) continue;
      const alarm = alarms && Object.hasOwn(alarms, id) ? alarms[id] : undefined;
      if (alarm?.active) {
        const text = badge(
          render.group,
          { x: 0, y: -56 },
          alarm.acknowledged ? labels.alarmActive : labels.alarmNew,
          "host-alarm",
        );
        overlays.push(text.getParent()!);
      }
      const rule = node.motion?.emphasis;
      if (!rule) continue;
      const marker = new Marker({
        name: "emphasis",
        listening: false,
        text: "◆",
        x: 0,
        y: -24,
        fontSize: 18,
        fill: rule.color,
        stroke: "#172033",
        strokeWidth: 1,
      });
      render.group.add(marker);
      overlays.push(marker);
      if (!single) continue;
      const cycles =
        previous?.id === id && JSON.stringify(previous.rule) === JSON.stringify(rule)
          ? previous.cycles
          : 0;
      const speed = Math.min(1, rate(id)) * rule.frequency;
      current = { marker, rule, id, speed, cycles };
      if (cycles >= rule.count) marker.destroy();
      else if (speed > 0) paint(marker, rule, cycles);
    }
  }
  function active() {
    return !!current && current.speed > 0 && current.cycles < current.rule.count;
  }
  function advance(seconds: number) {
    if (!current || !active()) return false;
    current.cycles += seconds * current.speed;
    if (current.cycles >= current.rule.count) {
      current.marker.destroy();
      return true;
    }
    paint(current.marker, current.rule, current.cycles);
    return false;
  }
  return { sync, clear, active, advance };
}
