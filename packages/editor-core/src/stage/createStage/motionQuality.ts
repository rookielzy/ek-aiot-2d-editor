import type Konva from "konva";
import type { MotionMetrics, MotionQuality } from "./publicTypes";

const levels = ["high", "balanced", "performance", "transitions", "static"] as const;

export function createMotionQuality(
  layer: Konva.Layer,
  world: Konva.Group,
  count: () => number,
  refresh: () => void,
) {
  let requested: MotionQuality = "auto";
  let index = 0,
    slow = 0,
    fast = 0,
    degradations = 0,
    retryAt = 0;
  let frameIntervalMs: number | null = null,
    updateLatencyMs: number | null = null,
    received: number | null = null;
  const listeners = new Set<(metrics: MotionMetrics) => void>();
  let lastReport = -Infinity;
  let trailing: ReturnType<typeof setTimeout> | undefined;
  function cancelReport() {
    clearTimeout(trailing);
    trailing = undefined;
  }
  let offscreen = false;
  let running = false;
  let reportNextDraw = false;
  const suspended = () => offscreen || document.hidden;
  let zoomedOut = world.scaleX() < 0.35;
  const lowZoom = () => zoomedOut && requested === "auto";
  const minimum = () => (lowZoom() ? levels.indexOf("performance") : 0);
  const effective = () => Math.max(index, minimum());
  const level = () => levels[effective()]!;
  const observer =
    typeof IntersectionObserver === "undefined"
      ? undefined
      : new IntersectionObserver((entries) => {
          const entry = entries[entries.length - 1];
          if (!entry || offscreen === !entry.isIntersecting) return;
          offscreen = !entry.isIntersecting;
          visibility();
        });
  observer?.observe(layer.getStage()!.container());
  function visibility() {
    received = null;
    slow = fast = 0;
    refresh();
    publish(true);
  }
  document.addEventListener("visibilitychange", visibility);
  world.on("scaleXChange.motionQuality", () => {
    const previous = zoomedOut;
    zoomedOut = world.scaleX() < 0.35;
    if (requested === "auto" && previous !== zoomedOut) visibility();
  });
  function read(): MotionMetrics {
    return {
      level: level(),
      reason: document.hidden
        ? "hidden"
        : offscreen
          ? "offscreen"
          : index < minimum()
            ? "zoom"
            : requested !== "auto"
              ? "manual"
              : index
                ? "slow"
                : null,
      frameIntervalMs,
      updateLatencyMs,
      degradations,
      activeCount: suspended() ? 0 : count(),
    };
  }
  function publish(force = false) {
    if (!listeners.size) return;
    const remaining = 500 - (performance.now() - lastReport);
    if (!force && remaining > 0) {
      // With no next frame, deliver the latest draw once without polling.
      if (!running && trailing === undefined) trailing = setTimeout(() => publish(true), remaining);
      return;
    }
    cancelReport();
    lastReport = performance.now();
    const metrics = read();
    for (const listener of listeners) listener(metrics);
  }
  layer.on("draw.motionQuality", () => {
    if (received !== null) {
      updateLatencyMs = performance.now() - received;
      received = null;
    }
    publish(reportNextDraw);
    reportNextDraw = false;
  });
  function change(next: number) {
    if (next > effective()) degradations++;
    index = next;
    slow = fast = 0;
    retryAt = performance.now() + 5000;
    reportNextDraw = true;
    refresh();
  }
  return {
    read,
    observe(listener: (metrics: MotionMetrics) => void) {
      listeners.add(listener);
      listener(read());
      return () => {
        listeners.delete(listener);
        if (!listeners.size) cancelReport();
      };
    },
    select(value: MotionQuality = "auto") {
      if (requested === value) return;
      requested = value;
      index = value === "auto" ? 0 : levels.indexOf(value);
      slow = fast = 0;
    },
    setRunning(next: boolean) {
      if (running !== next) reportNextDraw = true;
      running = next;
    },
    suspended,
    get level() {
      return level();
    },
    frame(ms: number) {
      if (!ms) {
        slow = fast = 0;
        return;
      }
      frameIntervalMs = ms;
      if (requested !== "auto") return;
      slow = ms > 33.4 ? slow + 1 : 0;
      fast = ms < 25 ? fast + 1 : 0;
      if (slow >= 12 && effective() < levels.length - 1) change(effective() + 1);
      else if (fast >= 120 && index > minimum()) change(index - 1);
    },
    receive() {
      if (suspended()) return;
      received ??= performance.now();
      // A stopped clock can probe recovery on fresh data without an idle timer.
      if (requested === "auto" && index > minimum() && !running && performance.now() >= retryAt)
        change(index - 1);
    },
    publish,
    destroy() {
      cancelReport();
      observer?.disconnect();
      document.removeEventListener("visibilitychange", visibility);
      world.off(".motionQuality");
      layer.off(".motionQuality");
      listeners.clear();
    },
  };
}
