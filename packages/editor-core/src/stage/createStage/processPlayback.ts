import Konva from "konva";
import { planProcessTrace, traceLimits } from "../../runtime/processTrace";
import type { createRuntimeDisplay } from "./runtimeDisplay";

export function createProcessPlayback(
  params: Parameters<typeof createRuntimeDisplay>[0],
  simplified: (id: string) => boolean,
  syncClock: () => void,
) {
  const lines = new Map<string, Konva.Line>();
  let routes: string[] = [];
  let elapsed = 0;
  let dwell: number = traceLimits.defaultMs;
  let moving = false;
  let finish: (() => void) | undefined;
  function stop() {
    if (!lines.size) return;
    for (const line of lines.values()) line.destroy();
    lines.clear();
    routes = [];
    moving = false;
    params.worldLayer.batchDraw();
    syncClock();
    const callback = finish;
    finish = undefined;
    callback?.();
  }
  function refresh() {
    if (!lines.size) return;
    moving = !routes.some(simplified);
    const index = Math.floor(elapsed / dwell);
    lines.forEach((line, id) => {
      line.visible(!moving || id === routes[index]);
      line.dashEnabled(moving);
    });
    params.worldLayer.batchDraw();
  }
  function set(
    ids: readonly string[] | null,
    ms: number = traceLimits.defaultMs,
    onEnd?: () => void,
  ) {
    stop();
    if (!ids) return true;
    if (!Number.isInteger(ms) || ms < traceLimits.minMs || ms > traceLimits.maxMs) return false;
    const plan = planProcessTrace(
      {
        nodes: [...params.nodeIdToNode.values()],
        topologicalConnections: params.getTraceConnections?.() ?? [],
      },
      ids,
    );
    if ("brokenAt" in plan) return false;
    for (const id of new Set(plan.routes)) {
      const render = params.nodeIdToRender.get(id);
      const shape = render?.primaryShape;
      if (!render || !(shape instanceof Konva.Line)) {
        stop();
        return false;
      }
      const line = new Konva.Line({
        name: "process-trace",
        points: shape.points(),
        stroke: "#06b6d4",
        strokeWidth: Math.max(4, shape.strokeWidth() + 2),
        dash: [18, 6],
        listening: false,
        opacity: 0.85,
      });
      render.group.add(line);
      lines.set(id, line);
    }
    routes = plan.routes;
    elapsed = 0;
    dwell = ms;
    finish = onEnd;
    refresh();
    syncClock();
    return true;
  }
  function advance(ms: number) {
    if (!moving) return;
    const previous = Math.floor(elapsed / dwell);
    // A delayed frame must not skip a selected branch.
    elapsed = Math.min(elapsed + ms, (previous + 1) * dwell);
    const index = Math.floor(elapsed / dwell);
    if (index >= routes.length) return stop();
    if (previous !== index) {
      lines.get(routes[previous]!)!.hide();
      lines.get(routes[index]!)!.show();
    }
    lines.get(routes[index]!)!.dashOffset(-(elapsed * 0.06) % 24);
  }
  return { set, stop, refresh, advance, active: () => moving };
}
