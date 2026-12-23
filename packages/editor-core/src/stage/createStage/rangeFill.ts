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

import { SVGPathData } from "svg-pathdata";
import { coordinates, curves, liquidPartIds } from "../../runtime/liquidParts";
import type { LiquidParts, LiquidPart } from "../../types/schema";

function liquid(
  group: Konva.Group,
  w: number,
  h: number,
  ratio: number,
  reverse = false,
  parts: LiquidParts = {},
) {
  const wave = new Konva.Line({
    name: "liquid-wave",
    closed: true,
    fill: "#0891b2",
    opacity: 0.83,
  });
  const ticks = Array.from({ length: 9 }, (_, index) => {
    const i = index + 1;
    return [w * 0.42, (h * i) / 10, w * (i === 5 ? 0.58 : 0.5), (h * i) / 10] as const;
  });
  const glass = { x: w * 0.29, width: w * 0.07, height: h };
  function target(id: LiquidPart) {
    let parent = group;
    let part = parts[id];
    if (part?.hidden) {
      parent = new Konva.Group({ visible: false });
      group.add(parent);
    }
    // A referenced part contributes its silhouette and its own mask, even when hidden.
    for (let depth = 0; part && part.kind !== "none" && depth < liquidPartIds.length; depth++) {
      const { kind, data } = part;
      const source = kind === "part" ? liquidPartIds.find((key) => key === data) : undefined;
      const path = kind === "path" ? curves(data) : [];
      const points =
        kind === "path" || source
          ? []
          : coordinates(data).map((n, i) => (n * (i % 2 ? h : w)) / 100);
      const [x = 0, y = 0, width = 0, height = 0] = points;
      const mask = new Konva.Group({
        clipFunc(ctx) {
          if (kind === "rect") ctx.rect(x, y, width, height);
          else if (kind === "circle") ctx.arc(x, y, (width * Math.min(w, h)) / w, 0, Math.PI * 2);
          else if (kind === "path") {
            for (const c of path) {
              if (c.type === SVGPathData.MOVE_TO) ctx.moveTo((c.x * w) / 100, (c.y * h) / 100);
              else if (c.type === SVGPathData.LINE_TO) ctx.lineTo((c.x * w) / 100, (c.y * h) / 100);
              else if (c.type === SVGPathData.CURVE_TO)
                ctx.bezierCurveTo(
                  (c.x1 * w) / 100,
                  (c.y1 * h) / 100,
                  (c.x2 * w) / 100,
                  (c.y2 * h) / 100,
                  (c.x * w) / 100,
                  (c.y * h) / 100,
                );
              else ctx.closePath();
            }
          } else if (source === "glass") ctx.rect(glass.x, 0, glass.width, h);
          else if (source === "ticks")
            for (const [a, b, c] of ticks) ctx.rect(a, b - 0.5, c - a, 1);
          else {
            const p = source === "wave" ? wave.points() : points;
            ctx.moveTo(p[0]!, p[1]!);
            for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i]!, p[i + 1]!);
            ctx.closePath();
          }
        },
      });
      parent.add(mask);
      parent = mask;
      part = source ? parts[source] : undefined;
    }
    return parent;
  }
  target("wave").add(wave);
  const scale = target("ticks");
  for (const tick of ticks) {
    scale.add(
      new Konva.Line({
        name: "liquid-tick",
        points: [...tick],
        stroke: "#164e63",
        strokeWidth: 1,
      }),
    );
  }
  target("glass").add(
    new Konva.Rect({
      name: "liquid-glass",
      ...glass,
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
        listening: false,
        x: (width - w) / 2,
        y: (height - h) / 2,
        clipFunc(ctx) {
          if (circle) ctx.arc(w / 2, h / 2, Math.min(w, h) / 2, 0, 2 * Math.PI);
          else ctx.rect(0, 0, w, h);
        },
      });
      const cover = render.bitmap?.face.findOne(".bitmap-cover");
      if (render.bitmap && cover) {
        // The bitmap face owns the local stacking order. Keep the readout outside it.
        render.bitmap.face.add(group);
        group.zIndex(cover.zIndex());
        layers.add(group);
      } else layer.add(group);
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
      const paint = liquid(group, w, h, ratio, rule.reverse, rule.parts);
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
