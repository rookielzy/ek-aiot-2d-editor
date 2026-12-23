import Konva from "konva";
import { planProcessTrace } from "../../runtime/processTrace";
import type { createRuntimeDisplay } from "./runtimeDisplay";

export function createProcessPlayback(
  params: Parameters<typeof createRuntimeDisplay>[0],
  simplified: (id: string) => boolean,
  syncClock: () => void,
) {
  let lines: Konva.Line[] = [];
  let routes: string[] = [];
  let elapsed = 0;
  let dwell = 1000;
  let moving = false;
  let finish: (() => void) | undefined;
  function stop() {
    if (!lines.length) return;
    for (const line of lines) line.destroy();
    lines = [];
    routes = [];
    moving = false;
    params.worldLayer.batchDraw();
    syncClock();
    const callback = finish;
    finish = undefined;
    callback?.();
  }
  function refresh() {
    if (!lines.length) return;
    moving = !routes.some(simplified);
    const index = Math.floor(elapsed / dwell);
    lines.forEach((line, i) => {
      line.visible(!moving || i === index);
      line.dashEnabled(moving);
    });
    params.worldLayer.batchDraw();
  }
  function set(ids: readonly string[] | null, ms = 1000, onEnd?: () => void) {
    stop();
    if (!ids) return true;
    if (!Number.isFinite(ms) || ms < 100 || ms > 60000) return false;
    const plan = planProcessTrace(
      {
        nodes: [...params.nodeIdToNode.values()],
        topologicalConnections: params.getTraceConnections?.() ?? [],
      },
      ids,
    );
    if ("brokenAt" in plan) return false;
    for (const id of plan.routes) {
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
      lines.push(line);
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
    elapsed += ms;
    const index = Math.floor(elapsed / dwell);
    if (index >= lines.length) return stop();
    if (previous !== index) {
      lines[previous]!.hide();
      lines[index]!.show();
    }
    lines[index]!.dashOffset(-(elapsed * 0.06) % 24);
  }
  return { set, stop, refresh, advance, active: () => moving };
}
