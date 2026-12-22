import { createInputFallback } from "../../runtime/inputFallback";
import { motionFieldKey } from "../../types/schema";
import { alignLocalOverlay } from "./localOverlay";
import { createMeters, meterText } from "./meter";
import Konva from "konva";
import type { NodeInstance } from "../../types/schema";
import type { NodeBindingValues } from "../../types/runtime";
import type { NodeRenderRef, StageUiMessages } from "../types";
import type { MotionPreview } from "./publicTypes";
import { evaluateRangeFill } from "../../runtime/rangeFill";
import { ROTATION_FEEDBACK_LABELS } from "../../runtime/rotation";
import { badge } from "./rotationPlayback";

function liquid(group: Konva.Group, w: number, h: number, ratio: number, reverse = false) {
  const wave = new Konva.Line({
    name: "liquid-wave",
    closed: true,
    fill: "#0891b2",
    opacity: 0.83,
  });
  group.add(wave);
  for (let i = 1; i < 10; i++) {
    group.add(
      new Konva.Line({
        name: "liquid-tick",
        points: [w * 0.42, (h * i) / 10, w * (i === 5 ? 0.58 : 0.5), (h * i) / 10],
        stroke: "#164e63",
        strokeWidth: 1,
      }),
    );
  }
  group.add(
    new Konva.Rect({
      name: "liquid-glass",
      x: w * 0.29,
      width: w * 0.07,
      height: h,
      fill: "#ffffff",
      opacity: 0.3,
    }),
  );
  return (phase: number, amplitude: number) => {
    const points: number[] = [];
    for (let i = 0; i <= 48; i++)
      points.push(
        (w * i) / 48,
        h * ((reverse ? ratio : 1 - ratio) + amplitude * Math.sin(2 * Math.PI * (i / 48 + phase))),
      );
    const edge = reverse ? 0 : h;
    wave.points([...points, w, edge, 0, edge]);
  };
}
export function createFillPlayback(
  rate: (id: string) => number,
  transitionRate: (id: string) => number,
  still: (id: string) => boolean,
) {
  const meters = createMeters();
  const applied = new Set<string>();
  const layers = new Set<Konva.Group>();
  const resolve = createInputFallback();
  const phases = new Map<string, number>();
  const follow = new Map<Konva.Group, Konva.Rect>();
  const waves = new Map<string, (seconds: number) => void>();
  function reset() {
    for (const layer of layers) layer.destroy();
    layers.clear();
    applied.clear();
    meters.reset();
    waves.clear();
    follow.clear();
  }
  function sync(
    nodes: Map<string, NodeInstance>,
    renders: Map<string, NodeRenderRef>,
    messages: StageUiMessages,
    preview: MotionPreview | null,
    live?: NodeBindingValues,
    issues: import("../../types/runtime").FeedbackIssues = {},
  ) {
    reset();
    for (const id of phases.keys()) if (!nodes.has(id)) phases.delete(id);
    const labels = messages.rotationFeedback ?? ROTATION_FEEDBACK_LABELS.zh;
    for (const [id, node] of nodes) {
      if (preview && (preview.nodeId !== id || !("rangeFill" in preview))) continue;
      const rule = preview && "rangeFill" in preview ? preview.rangeFill : node.motion?.rangeFill;
      const render = renders.get(id);
      if (!rule?.enabled || !render || render.materialWarningFrame || !node.visual.visible)
        continue;
      const values = live && Object.prototype.hasOwnProperty.call(live, id) ? live[id] : undefined;
      const raw = preview
        ? preview.sample
        : values && Object.prototype.hasOwnProperty.call(values, motionFieldKey(rule))
          ? values[motionFieldKey(rule)]
          : undefined;
      const fallback =
        rule.fallback && !preview ? resolve(id, rule, raw, issues, labels) : undefined;
      const reading = evaluateRangeFill(rule, fallback ? fallback.value : raw);
      const { width, height } = node.visual;
      const circle = node.type === "circle";
      const w = circle ? Math.min(width, height) : width;
      const h = circle ? w : height;
      const layer = new Konva.Group({ listening: false, name: "range-layer" });
      layers.add(layer);
      render.primaryShape.getParent()!.add(layer);
      layer.zIndex(render.primaryShape.zIndex() + 1);
      const text = [
        preview ? labels.simulated : fallback?.note,
        ...(rule.kind === "meter"
          ? [meterText(node.type, rule, reading, labels)]
          : [
              labels[rule.kind],
              reading ? [reading.value, rule.unit].join(" ").trim() : labels.unknownSignal,
              reading?.outside ? labels.clamped : "",
            ]),
      ]
        .filter(Boolean)
        .join(" · ");
      const marker = badge(layer, { x: 0, y: height + 4 }, text, "range-feedback");
      const maxWidth = Math.max(96, width);
      if (marker.width() > maxWidth) marker.width(maxWidth);
      if (reading) applied.add(id);
      if (rule.kind === "meter") {
        meters.draw(
          id,
          rule,
          reading,
          layer,
          w,
          h,
          fallback?.held ? 0 : transitionRate(id),
          still(id) || !!fallback?.held,
        );
        continue;
      }
      if (!reading) continue;
      const group = new Konva.Group({
        x: (width - w) / 2,
        y: (height - h) / 2,
        clipFunc(ctx) {
          if (circle) ctx.arc(w / 2, h / 2, Math.min(w, h) / 2, 0, 2 * Math.PI);
          else ctx.rect(0, 0, w, h);
        },
      });
      layer.add(group);
      if (node.type === "rect" && render.primaryShape instanceof Konva.Rect) {
        follow.set(group, render.primaryShape);
        alignLocalOverlay(group, render.primaryShape);
      }
      const ratio = reading.ratio;
      const fill = "#0284c7";
      if (rule.kind === "ring") {
        const radius = Math.min(w, h) / 2;
        group.add(
          new Konva.Arc({
            name: "range-ring",
            x: w / 2,
            y: h / 2,
            rotation: -90,
            angle: 360 * ratio,
            outerRadius: radius,
            innerRadius: radius * 0.7,
            fill,
          }),
        );
        continue;
      }
      if (rule.kind === "segmented") {
        for (let i = 0; i < 10 * ratio; i++)
          group.add(
            new Konva.Rect({
              name: "range-segment",
              x: (w * (i + 0.05)) / 10,
              width: w * 0.09 * Math.min(1, 10 * ratio - i),
              height: h,
              fill,
            }),
          );
        continue;
      }
      if (rule.kind === "horizontal" || rule.kind === "vertical" || rule.kind === "pressure") {
        const height = rule.kind === "pressure" ? Math.min(h * 0.12, 10) : h;
        if (rule.kind === "pressure")
          group.add(new Konva.Rect({ y: h - height, width: w, height, fill: "#cbd5e1" }));
        const vertical = rule.kind === "vertical";
        group.add(
          new Konva.Rect({
            name: "range-bar",
            width: vertical ? w : w * ratio,
            height: vertical ? h * ratio : height,
            y: vertical ? h * (1 - ratio) : h - height,
            fill,
          }),
        );
        continue;
      }
      const paint = liquid(group, w, h, ratio, rule.reverse);
      const amplitude = Math.min(rule.amplitude / 100, ratio, 1 - ratio);
      const speed = fallback?.held ? 0 : rate(id) * rule.speed;
      paint(phases.get(id) ?? 0, rule.speed && !still(id) ? amplitude : 0);
      if (speed && amplitude)
        waves.set(id, (seconds) => {
          const phase = ((phases.get(id) ?? 0) + seconds * speed) % 1;
          phases.set(id, phase);
          paint(phase, amplitude);
        });
    }
    meters.finish();
  }
  return {
    sync,
    clear() {
      reset();
      phases.clear();
      meters.clear();
    },
    playing: (id: string) => applied.has(id),
    count: () => waves.size + meters.count(),
    active: () => waves.size > 0 || meters.active(),
    advance(seconds: number) {
      meters.advance(seconds);
      for (const [mask, body] of follow) alignLocalOverlay(mask, body);
      for (const draw of waves.values()) draw(seconds);
    },
  };
}
