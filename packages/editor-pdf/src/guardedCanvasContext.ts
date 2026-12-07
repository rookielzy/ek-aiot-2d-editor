const CANVAS_DRAW_METHODS = new Set<string | symbol>([
  "fillRect",
  "strokeRect",
  "clearRect",
  "fill",
  "stroke",
  "drawImage",
  "putImageData",
  "fillText",
  "strokeText",
]);

export interface AbortGuardedCanvasContext {
  readonly context: CanvasRenderingContext2D;
  readonly unwind: () => void;
}

/**
 * Wraps a 2D rendering context so that once `isCancelled()` becomes true,
 * no pixel-writing operations or state mutations ever reach the underlying canvas.
 * Tracks `save`/`restore` depth so the caller can cleanly unwind state on teardown.
 */
export function createAbortGuardedContext(
  targetCtx: CanvasRenderingContext2D,
  isCancelled: () => boolean,
): AbortGuardedCanvasContext {
  let saveDepth = 0;

  const context = new Proxy(targetCtx, {
    get(target, prop) {
      if (prop === "save") {
        return () => {
          if (isCancelled()) return;
          saveDepth += 1;
          target.save();
        };
      }
      if (prop === "restore") {
        return () => {
          if (isCancelled()) return;
          if (saveDepth > 0) {
            saveDepth -= 1;
            target.restore();
          }
        };
      }

      const value: unknown = Reflect.get(target, prop, target);
      if (typeof value !== "function") {
        return value;
      }

      if (CANVAS_DRAW_METHODS.has(prop)) {
        return (...args: unknown[]): unknown => {
          if (isCancelled()) return undefined;
          return Reflect.apply(value, target, args);
        };
      }

      return (...args: unknown[]): unknown => Reflect.apply(value, target, args);
    },

    set(target, prop, value) {
      if (isCancelled()) {
        return true;
      }
      return Reflect.set(target, prop, value, target);
    },
  });

  return {
    context,
    unwind() {
      while (saveDepth > 0) {
        saveDepth -= 1;
        targetCtx.restore();
      }
    },
  };
}
