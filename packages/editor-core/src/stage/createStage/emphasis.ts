import { transformEffects } from "../../runtime/bodyTransform";
import Konva from "konva";
import type { Emphasis, NodeInstance } from "../../types/schema";
import type { NodeRenderRef, StageUiMessages } from "../types";
import type { HostAlarms } from "./publicTypes";
import { ROTATION_FEEDBACK_LABELS } from "../../runtime/rotation";
import { badge } from "./rotationPlayback";

// Keep labels upright and independent of design opacity, rotation and scaling.
function anchor(render: NodeRenderRef, node: NodeInstance) {
  const { width, height } = node.visual;
  const matrix = render.group.getTransform();
  const corners = [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: 0, y: height },
    { x: width, y: height },
  ].map((p) => matrix.point(p));
  const top = Math.min(...corners.map((p) => p.y));
  const bottom = Math.max(...corners.map((p) => p.y));
  const x = Math.max(0, Math.min(...corners.map((p) => p.x)));
  const gap = node.motion?.styles?.length ? 36 : 0;
  return { x, y: top >= gap + 60 ? top - gap : bottom + 96 };
}

export function glowFrame(
  node: NodeInstance,
  render: NodeRenderRef,
  outline: boolean,
  color: string,
) {
  const { x, y, width, height, rotation, scaleX, scaleY } = node.visual;
  const attrs = {
    name: "emphasis-frame",
    x,
    y,
    rotation,
    scaleX,
    scaleY,
    stroke: color,
    strokeWidth: 2,
    strokeScaleEnabled: false,
    listening: false,
  };
  const shape = render.primaryShape;
  if (outline && shape instanceof Konva.Circle)
    return new Konva.Ellipse({
      ...attrs,
      offsetX: -width / 2,
      offsetY: -height / 2,
      radiusX: width / 2,
      radiusY: height / 2,
    });
  if (outline && shape instanceof Konva.Line)
    return new Konva.Line({ ...attrs, points: shape.points(), closed: shape.closed() });
  const gap = outline ? 0 : 4;
  return new Konva.Rect({
    ...attrs,
    offsetX: gap,
    offsetY: gap,
    width: width + gap * 2,
    height: height + gap * 2,
    cornerRadius: gap,
  });
}
function paint(marker: Konva.Shape, rule: Emphasis, cycles: number) {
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
      else {
        const contrast = parseInt(rule.color.slice(3, 5), 16) > 128 ? "#101010" : "#ffffff";
        marker.fill(phase < 0.5 ? rule.color : contrast);
      }
      break;
    case "glow":
      marker.shadowColor(rule.color);
      marker.shadowBlur(rule.radius);
      marker.shadowOpacity((rule.intensity * (1 - Math.cos(phase * Math.PI * 2))) / 2);
  }
}

export function createEmphasisPlayback(world: Konva.Group, rate: (id: string) => number) {
  const overlays: Konva.Node[] = [];
  let current:
    | { marker: Konva.Shape; rule: Emphasis; speed: number; cycles: number; id: string }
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
    for (const [id, node] of nodes) {
      if (!single) break;
      if (!node.visual.visible || !rate(id)) continue;
      const { emphasis, transform, styles } = node.motion ?? {};
      const activeEmphasis = emphasis?.enabled === false ? undefined : emphasis;
      if (
        (activeEmphasis && seen) ||
        styles?.some((rule) => rule.enabled && rule.alternateWith) ||
        transformEffects(transform).some(
          (effect) => effect.enabled && (effect.kind === "opacity" || effect.kind === "breathe"),
        )
      )
        single = false;
      if (activeEmphasis) seen = true;
    }
    for (const [id, node] of nodes) {
      const render = renders.get(id);
      if (!render || !node.visual.visible) continue;
      const alarm =
        alarms && Object.prototype.hasOwnProperty.call(alarms, id) ? alarms[id] : undefined;
      const rule = node.motion?.emphasis?.enabled === false ? undefined : node.motion?.emphasis;
      if (!alarm?.active && !rule) continue;
      const group = new Konva.Group({ ...anchor(render, node), listening: false });
      world.add(group);
      overlays.push(group);
      if (alarm?.active)
        badge(
          group,
          { x: 0, y: -56 },
          alarm.acknowledged ? labels.alarmActive : labels.alarmNew,
          "host-alarm",
        );
      if (!rule) continue;
      let marker: Konva.Shape;
      if (rule.kind === "glow" && rule.target && rule.target !== "marker") {
        marker = glowFrame(node, render, rule.target === "outline", rule.color);
        world.add(marker);
        overlays.push(marker);
      } else {
        marker = new Konva.Text({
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
        group.add(marker);
      }
      if (!single) continue;
      const speed = Math.min(1, rate(id)) * rule.frequency;
      if (!speed && (seen || previous?.id !== id)) continue;
      const cycles =
        previous?.id === id && JSON.stringify(previous.rule) === JSON.stringify(rule)
          ? previous.cycles
          : 0;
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
  return { sync, clear, active, advance, playing: (id: string) => current?.id === id && active() };
}
