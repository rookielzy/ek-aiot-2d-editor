import Konva from "konva";
import {
  motionFieldKey,
  motionIssueKey,
  type NodeInstance,
  type PathTravel,
} from "../../types/schema";
import type { NodeBindingValues, FeedbackIssues } from "../../types/runtime";
import type { MotionSources } from "../../runtime/motionDiagnostics";
import type { NodeRenderRef, StageUiMessages } from "../types";
import { ROTATION_FEEDBACK_LABELS } from "../../runtime/rotation";
import { badge } from "./rotationPlayback";
import { wrap } from "./bodyPlayback";

type Point = { x: number; y: number };
function route(points: Point[]) {
  const segments: (Point & { a: Point; start: number })[] = [];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!,
      b = points[i]!,
      dx = b.x - a.x,
      dy = b.y - a.y,
      length = Math.hypot(dx, dy);
    if (!length) continue;
    segments.push({ a, x: dx / length, y: dy / length, start: total });
    total += length;
  }
  if (!segments.length) return;
  return (fraction: number, offset: number) => {
    const distance = total * fraction;
    let lo = 0,
      hi = segments.length;
    while (lo + 1 < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (segments[mid]!.start <= distance) lo = mid;
      else hi = mid;
    }
    const s = segments[lo]!;
    return {
      x: s.a.x + s.x * (distance - s.start) - s.y * offset,
      y: s.a.y + s.y * (distance - s.start) + s.x * offset,
      angle: Math.atan2(s.y, s.x),
    };
  };
}
type Track = {
  rule: PathTravel;
  progress: number;
  layers: Konva.Group[];
  marker: Konva.Text;
  last?: { value: number; stamp: string };
  paint: (fraction: number) => void;
};
export function createTravelPlayback(rate: (id: string) => number) {
  const tracks = new Map<string, Track>();
  function clear() {
    for (const { layers, marker } of tracks.values()) {
      marker.getParent()?.destroy();
      for (const layer of layers) {
        const parent = layer.getParent(),
          child = layer.getChildren()[0];
        if (parent && child) {
          const index = layer.zIndex();
          child.moveTo(parent);
          child.zIndex(index);
        }
        layer.destroy();
      }
    }
    tracks.clear();
  }
  function sync(
    nodes: Map<string, NodeInstance>,
    renders: Map<string, NodeRenderRef>,
    allow: (id: string) => boolean,
  ) {
    const previous = new Map(tracks);
    clear();
    for (const [id, node] of nodes) {
      const rule = node.motion?.travel,
        render = renders.get(id);
      if (!rule?.enabled || !render || !node.visual.visible || (rule.mode === "demo" && !allow(id)))
        continue;
      const path = nodes.get(rule.pathId)?.geometryData,
        ref = renders.get(rule.pathId);
      const sample =
        path && ref && route(path.points.map((p) => ref.group.getTransform().point(p)));
      if (!sample) continue;
      const shapes = [render.primaryShape];
      if (render.imageShape) shapes.push(render.imageShape);
      const layers = [...new Set([...shapes, ...(render.bitmap ? [render.bitmap.face] : [])])].map(
        (shape) => {
          const layer = wrap(shape);
          layer.name("path-travel");
          return layer;
        },
      );
      const group = render.group,
        v = node.visual;
      const marker = badge(group, { x: 0, y: -30 }, "", "travel-status");
      const inverse = group.getTransform().copy().invert();
      const old = previous.get(id);
      const track: Track = {
        rule,
        layers,
        marker,
        progress: old?.rule.mode === "demo" && old.rule.pathId === rule.pathId ? old.progress : 0,
        last:
          rule.mode === "measured" &&
          old?.rule.mode === "measured" &&
          motionFieldKey(old.rule) === motionFieldKey(rule)
            ? old.last
            : undefined,
        paint(fraction) {
          const p = sample((fraction * rule.end) / 100, rule.offset);
          const local = inverse
            .copy()
            .translate(p.x, p.y)
            .rotate(rule.follow ? p.angle : (v.rotation * Math.PI) / 180)
            .scale(v.scaleX, v.scaleY)
            .translate(-v.width / 2, -v.height / 2);
          for (const layer of layers) layer.setAttrs(local.decompose());
          marker.getParent()?.position(inverse.point({ x: p.x, y: p.y - 30 }));
        },
      };
      tracks.set(id, track);
    }
  }
  function update(
    values: NodeBindingValues | undefined,
    issues: FeedbackIssues,
    sources: MotionSources,
    ui: StageUiMessages,
  ) {
    const labels = ui.rotationFeedback ?? ROTATION_FEEDBACK_LABELS.zh;
    for (const [id, t] of tracks) {
      const r = t.rule;
      if (r.mode === "demo") {
        t.marker.text(labels.illustrated);
        t.paint(t.progress);
        continue;
      }
      const fields = values?.[id],
        value = fields?.[motionFieldKey(r)];
      const issue = issues[motionIssueKey(id, r)];
      if (!issue && typeof value === "number" && Number.isFinite(value)) {
        const packet =
          fields?.["\0travel.time"] === undefined
            ? sources.readings?.find(
                (p) =>
                  p.connectionId === r.device.connectionId &&
                  p.deviceId === r.device.deviceId &&
                  p.propertyId === r.propertyId,
              )
            : undefined;
        const time = fields?.["\0travel.time"] ?? packet?.sampledAt ?? packet?.receivedAt;
        const stamp =
          typeof time === "number" && Math.abs(time) <= 8.64e15
            ? new Date(time).toISOString()
            : "—";
        t.last = { value, stamp };
      } else if (issue !== "expired") delete t.last;
      if (t.last) {
        t.paint(Math.max(0, Math.min(1, t.last.value / r.max)));
        const permitted = sources.canRead?.(id, r.propertyId, r.device) === true;
        t.marker.text(
          [
            issue ? labels.expired : labels.measured,
            ...(permitted ? [t.last.value] : []),
            ...(issue ? [t.last.stamp] : []),
          ].join(" · "),
        );
      } else {
        for (const layer of t.layers) layer.setAttrs(new Konva.Transform().decompose());
        t.marker.getParent()?.position({ x: 0, y: -30 });
        t.marker.text(
          issue
            ? labels[issue]
            : value === null
              ? labels.empty
              : value === undefined
                ? labels.waiting
                : labels.typeMismatch,
        );
      }
    }
  }
  function active() {
    for (const [id, t] of tracks)
      if (t.rule.mode === "demo" && t.progress < 1 && rate(id)) return true;
    return false;
  }
  function advance(seconds: number) {
    for (const [id, t] of tracks) {
      const r = t.rule;
      if (r.mode !== "demo" || t.progress >= 1) continue;
      const next = t.progress + (seconds * rate(id) * 1000) / r.durationMs;
      t.progress = r.loop ? next % 1 : Math.min(1, next);
      t.paint(t.progress);
    }
  }
  function playing(id: string) {
    const track = tracks.get(id);
    return track?.rule.mode === "demo" ? track.progress < 1 && !!rate(id) : !!track?.last;
  }
  return { clear, sync, update, active, advance, playing };
}
