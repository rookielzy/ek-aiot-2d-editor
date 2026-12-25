import { interactionEvents } from "../../runtime/motionEvents";
import { bindEventSource } from "./eventSource";
import type Konva from "konva";
import type { MotionEventRule, MotionEvents, MotionNotice } from "../../runtime/motionEvents";
import type { NodeInstance } from "../../types/schema";
import type { NodeRenderRef } from "../types";
import { createScenePlayback } from "./scenePlayback";
import { glowFrame } from "./emphasis";

type Track = { targetId: string; rule: MotionEventRule; pending: Track[][] };
type Run = {
  track: Track;
  path: Track[];
  marker: Konva.Shape;
  elapsed: number;
  cycle: number;
  initial: number;
};
type Reason = NonNullable<MotionNotice["reason"]>;

export function createEventPlayback(
  {
    worldGroup,
    nodeIdToNode: nodes,
    nodeIdToRender: renders,
  }: {
    worldGroup: Konva.Group;
    nodeIdToNode: Map<string, NodeInstance>;
    nodeIdToRender: Map<string, NodeRenderRef>;
  },
  rate: (id: string) => number,
  syncClock: () => void,
  allowed: (id: string, sweep: boolean) => boolean,
) {
  const listeners = new Set<(event: MotionNotice) => void>();
  const runs = new Set<Run>();
  let tracks: Track[] = [];
  let enabled = false,
    disposed = false,
    notifying = false;
  let windowStart = 0,
    budget = 0;
  function notify(event: MotionNotice) {
    if (notifying) return;
    notifying = true;
    try {
      for (const listener of [...listeners]) {
        try {
          listener({ ...event });
        } catch (error) {
          window.reportError?.(error);
        }
      }
    } finally {
      notifying = false;
    }
  }
  const scene = createScenePlayback(nodes, renders, rate, allowed, (type, targetId, rule) =>
    send({ type, targetId, ruleId: rule.id }),
  );
  function limited({ targetId, rule }: Track, reason: Reason) {
    notify({ type: "limited", targetId, ruleId: rule.id, reason });
  }
  function send(event: MotionNotice, path: Track[] = []) {
    notify(event);
    for (const track of tracks) {
      const { targetId, rule } = track;
      if (rule.event !== event.type) continue;
      if (event.type === "host") {
        if (targetId !== event.targetId || event.name !== rule.name) continue;
      } else if (
        !event.type.startsWith("scene-") &&
        ((rule.sourceId ?? targetId) !== event.targetId ||
          (rule.sourceRuleId && rule.sourceRuleId !== event.ruleId))
      )
        continue;
      trigger(track, path);
    }
  }
  function report(run: Run, type: "start" | "cycle" | "complete" | "stop") {
    send({ type, targetId: run.track.targetId, ruleId: run.track.rule.id }, run.path);
  }
  function finish(run: Run, type: "stop" | "complete") {
    if (!runs.delete(run)) return;
    run.marker.destroy();
    report(run, type);
    const next = run.track.pending.shift();
    if (next) trigger(run.track, next);
  }
  function cancel(track: Track) {
    track.pending.length = 0;
    for (const run of [...runs]) if (run.track === track) finish(run, "stop");
  }
  function trigger(track: Track, path: Track[]) {
    const { targetId, rule } = track;
    const node = nodes.get(targetId),
      render = renders.get(targetId);
    if (!node?.visual.visible || !render) return;
    if (path.includes(track) || path.length >= 12) return limited(track, "cycle-limit");
    const now = performance.now();
    if (now - windowStart >= 1000) {
      windowStart = now;
      budget = 0;
    }
    if (++budget > 256) {
      if (budget === 257) limited(track, "rate-limit");
      return;
    }
    if (rule.effect) return scene.start(targetId, rule);
    const current = [...runs].filter((r) => r.track === track);
    let initial = 1;
    if (current.length) {
      const limit = rule.limit ?? 2;
      switch (rule.retrigger ?? "smooth") {
        case "ignore":
          return limited(track, "ignored");
        case "merge":
        case "queue":
          if (rule.retrigger === "merge" && track.pending.length) return limited(track, "merged");
          if (track.pending.length >= limit) return limited(track, "queue-limit");
          track.pending.push(path);
          return;
        case "parallel":
          if (current.length >= limit) return limited(track, "parallel-limit");
          break;
        case "smooth":
          initial = current[0]!.marker.opacity();
          cancel(track);
          break;
        case "restart":
          cancel(track);
          break;
      }
    }
    if (runs.size >= 128) return limited(track, "active-limit");
    const marker = glowFrame(node, render, false, rule.color);
    marker.name("motion-event").opacity(initial);
    worldGroup.add(marker);
    const run = { track, marker, initial, elapsed: 0, cycle: 0, path: [...path, track] };
    runs.add(run);
    report(run, "start");
    syncClock();
  }
  function held(rule: MotionEventRule) {
    return rule.event === "enter" || rule.event === "focus";
  }
  const isAdvancing = ({ track }: Run) => !held(track.rule) && rate(track.targetId) > 0;
  function active() {
    return scene.count() > 0 || [...runs].some(isAdvancing);
  }
  function advance(seconds: number) {
    scene.advance(seconds);
    if (!runs.size) return syncClock();
    for (const run of [...runs]) {
      const { rule, targetId } = run.track;
      if (!runs.has(run) || held(rule)) continue;
      run.elapsed += seconds * 1000 * rate(targetId);
      const phase = run.elapsed / (rule.durationMs ?? 1000);
      const count = rule.count ?? 1;
      while (run.cycle < count && run.cycle < Math.floor(phase)) {
        run.cycle++;
        report(run, "cycle");
        if (!runs.has(run)) break;
      }
      if (phase >= count) finish(run, "complete");
      else
        run.marker.opacity((run.cycle ? 1 : run.initial) * (1 - (phase % 1)) + 0.2 * (phase % 1));
    }
    syncClock();
  }
  const sources = new Map<string, ReturnType<typeof bindEventSource>>();
  function syncSources() {
    const ids = new Set<string>();
    for (const { rule, targetId } of tracks) {
      if (!leaving && interactionEvents.some((event) => event === rule.event))
        ids.add(rule.sourceId ?? targetId);
    }
    for (const [id, source] of sources) {
      if (
        !ids.has(id) ||
        !nodes.get(id)?.visual.visible ||
        renders.get(id)?.group !== source.group
      ) {
        for (const t of tracks)
          if (held(t.rule) && (t.rule.sourceId ?? t.targetId) === id) cancel(t);
        source.remove();
        sources.delete(id);
      }
    }
    for (const id of ids) {
      const group = renders.get(id)?.group;
      if (!group || sources.has(id) || !nodes.get(id)?.visual.visible) continue;
      sources.set(
        id,
        bindEventSource(group, id, (type) => {
          if (!enabled) return;
          for (const track of tracks) {
            const { rule, targetId } = track;
            if ((rule.sourceId ?? targetId) !== id) continue;
            if (
              (type === "leave" && rule.event === "enter") ||
              (type === "blur" && rule.event === "focus")
            )
              cancel(track);
          }
          send({ type, targetId: id });
        }),
      );
    }
  }
  let leaving = false;
  function leaveScene() {
    if (!enabled || leaving || notifying) return;
    leaving = true;
    scene.skip();
    syncSources();
    send({ type: "scene-exit", targetId: "" });
    scene.compose();
    syncClock();
  }
  function exit() {
    if (!enabled) return;
    leaveScene();
    enabled = false;
    tracks = [];
    scene.clear();
    syncSources();
    for (const run of [...runs]) cancel(run.track);
    syncClock();
  }
  function sync() {
    if (disposed) return;
    const next: Track[] = [];
    for (const node of nodes.values())
      for (const rule of node.motion?.events ?? []) {
        if (rule.enabled === false) continue;
        next.push({ targetId: node.id, rule, pending: [] });
      }
    if (
      enabled &&
      tracks.length === next.length &&
      next.every(
        (t, i) =>
          t.targetId === tracks[i]?.targetId &&
          JSON.stringify(t.rule) === JSON.stringify(tracks[i]?.rule),
      )
    ) {
      scene.sync();
      syncSources();
      return;
    }
    exit();
    tracks = next;
    if (!nodes.size) return;
    leaving = false;
    enabled = true;
    syncSources();
    send({ type: "scene-enter", targetId: "" });
    scene.compose();
    syncClock();
  }
  const api: MotionEvents = {
    leaveScene,
    skipEntrance() {
      if (!notifying) {
        scene.skip();
        syncClock();
      }
    },
    subscribe(fn) {
      if (!disposed) listeners.add(fn);
      return () => listeners.delete(fn);
    },
    emit(targetId, name) {
      if (enabled && !leaving && !notifying && nodes.has(targetId))
        send({ type: "host", targetId, name });
    },
    stop(id, ruleId) {
      if (!enabled || notifying) return;
      scene.stop(id, ruleId);
      for (const t of tracks) if (t.targetId === id && (!ruleId || t.rule.id === ruleId)) cancel(t);
      syncClock();
    },
  };
  return {
    api,
    detachScene: scene.detach,
    settleEntrance() {
      if (!notifying) {
        scene.skip(true);
        syncClock();
      }
    },
    activeRules: (id: string) => [
      ...scene.ids(id),
      ...[...runs]
        .filter((run) => run.track.targetId === id)
        .map((run) => "events:" + run.track.rule.id),
    ],
    count: () => scene.count() + [...runs].filter(isAdvancing).length,
    active,
    advance,
    sync,
    exit,
    destroy() {
      disposed = true;
      exit();
      listeners.clear();
    },
  };
}
