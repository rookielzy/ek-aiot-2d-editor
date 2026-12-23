import Konva from "konva";
import {
  motionFieldKey,
  motionIssueKey,
  type NodeInstance,
  type PathTravel,
} from "../../types/schema";
import type { BindingRuntimeValue, NodeBindingValues, FeedbackIssues } from "../../types/runtime";
import type { MotionSources } from "../../runtime/motionDiagnostics";
import type { NodeRenderRef, StageUiMessages } from "../types";
import { ROTATION_FEEDBACK_LABELS } from "../../runtime/rotation";
import { badge } from "./rotationPlayback";
import { wrap } from "./bodyPlayback";

import { createPathSampler } from "../../runtime/pathTravel";
type Track = {
  rule: PathTravel;
  progress: number;
  input?: {
    value: BindingRuntimeValue | undefined;
    issue: FeedbackIssues[string] | undefined;
    time: number | undefined;
    permitted: boolean;
  };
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
        path && ref && createPathSampler(path.points.map((p) => ref.group.getTransform().point(p)));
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
      marker.getParent()?.setAttrs(
        inverse
          .copy()
          .translate(v.x, v.y - 30)
          .decompose(),
      );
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
        if (t.marker.text() === labels.illustrated) continue;
        t.marker.text(labels.illustrated);
        t.paint(t.progress);
        continue;
      }
      if (!r.device) continue;
      const device = r.device;
      const fields = values?.[id],
        value = fields?.[motionFieldKey(r)];
      const issue = issues[motionIssueKey(id, r)];
      const packet =
        fields?.["\0travel.time"] === undefined
          ? sources.readings?.find(
              (p) =>
                p.connectionId === device.connectionId &&
                p.deviceId === device.deviceId &&
                p.propertyId === r.propertyId,
            )
          : undefined;
      const stampValue = fields?.["\0travel.time"] ?? packet?.sampledAt ?? packet?.receivedAt;
      const time = typeof stampValue === "number" ? stampValue : undefined;
      const permitted = sources.canRead?.(id, r.propertyId, device) === true;
      const prior = t.input;
      if (
        prior &&
        prior.value === value &&
        prior.issue === issue &&
        prior.time === time &&
        prior.permitted === permitted
      )
        continue;
      t.input = { value, issue, time, permitted };
      if (!issue && typeof value === "number" && Number.isFinite(value)) {
        const stamp =
          typeof time === "number" && Math.abs(time) <= 8.64e15
            ? new Date(time).toISOString()
            : "—";
        t.last = { value, stamp };
      } else if (issue !== "expired") delete t.last;
      if (t.last) {
        t.paint(Math.max(0, Math.min(1, t.last.value / r.max)));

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
