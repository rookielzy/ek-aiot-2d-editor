import { sampleFrame, validFrameAsset, type FrameAsset } from "../../materials/frameAsset";
import type { NodeInstance } from "../../types/schema";
import type { NodeRenderRef, StageUiMessages } from "../types";
import type { CreateStageOptions } from "./publicTypes";
import { badge } from "./rotationPlayback";
import { ROTATION_FEEDBACK_LABELS } from "../../runtime/rotation";

const budget = 64 * 1024 * 1024;
export function createFramePlayback(
  resolve: CreateStageOptions["resolveMaterialByType"],
  rate: (id: string) => number,
  draw: () => void,
  clock: () => void,
) {
  let bytes = 0;
  function load(
    asset: FrameAsset,
    render: NodeRenderRef,
    sources: (string | undefined)[],
    key: string,
    messages: StageUiMessages,
  ) {
    const images: HTMLCanvasElement[] = [];
    let pending: HTMLImageElement | undefined;
    let used = 0,
      elapsed = 0,
      previous = -1,
      done = false,
      ready = false,
      failed = false;
    let warning: ReturnType<typeof badge> | undefined;
    let settle!: () => void;
    render.frameReady = new Promise<void>((resolve) => {
      settle = resolve;
    });
    function release() {
      settle();
      render.setFrame?.();
      if (pending) {
        pending.onload = pending.onerror = null;
        pending.removeAttribute("src");
        pending = undefined;
      }
      for (const image of images) image.width = 0;
      images.length = 0;
      bytes -= used;
      used = 0;
    }
    function fail(reason: string) {
      failed = true;
      const index = images.length + 1;
      release();
      warning = badge(render.group, { x: 0, y: 0 }, reason + " · " + index, "frame-warning");
      draw();
      clock();
    }
    function advance(seconds: number, seeking: boolean) {
      if (failed || done || (!ready && !seeking)) return;
      elapsed += seconds * 1000;
      if (!ready) return;
      const sample = sampleFrame(asset, elapsed);
      done = sample.done;
      const i = sample.index;
      if (previous === i) return;
      previous = i;
      const img = images[asset.grid ? 0 : i]!;
      const { columns, rows } = asset.grid ?? { columns: 1, rows: 1 };
      const width = img.width / columns,
        height = img.height / rows;
      render.setFrame?.({
        image: img,
        crop: {
          x: (i % columns) * width,
          y: asset.grid ? Math.floor(i / columns) * height : 0,
          width,
          height,
        },
      });
      draw();
    }
    const labels = messages.rotationFeedback ?? ROTATION_FEEDBACK_LABELS.zh;
    function next() {
      const src = sources[images.length];
      const img = new Image();
      pending = img;
      if (!src) return fail(labels.frameFailed);
      img.crossOrigin = "anonymous";
      img.onerror = () => fail(labels.frameFailed);
      img.onload = () => {
        img.onload = img.onerror = null;
        const w = img.naturalWidth,
          h = img.naturalHeight;
        if (
          !w ||
          !h ||
          (images.length > 0 && (w !== images[0]!.width || h !== images[0]!.height)) ||
          w % (asset.grid?.columns ?? 1) ||
          h % (asset.grid?.rows ?? 1)
        )
          return fail(labels.frameSize);
        const size = w * h * 4;
        if (bytes + size > budget) return fail(labels.frameBudget);
        // Freeze the source once so browser image animation cannot move the playhead.
        const snapshot = document.createElement("canvas");
        snapshot.width = w;
        snapshot.height = h;
        try {
          const ctx = snapshot.getContext("2d");
          if (!ctx) return fail(labels.frameFailed);
          ctx.drawImage(img, 0, 0);
        } catch {
          return fail(labels.frameFailed);
        }
        img.removeAttribute("src");
        pending = undefined;
        images.push(snapshot);
        used += size;
        bytes += size;
        if (images.length < sources.length) next();
        else {
          ready = true;
          settle();
          advance(0, false);
          clock();
        }
      };
      img.src = src;
    }
    next();
    return {
      render,
      key,
      advance,
      active: () =>
        ready &&
        !done &&
        !failed &&
        (asset.start !== asset.end ||
          (asset.cycles > 0 && asset.stop !== "hold" && asset.stop !== asset.start)),
      dispose() {
        warning?.getParent()?.destroy();
        release();
      },
    };
  }
  const items = new Map<string, ReturnType<typeof load>>();
  function sync(
    nodes: Map<string, NodeInstance>,
    renders: Map<string, NodeRenderRef>,
    enabled: (id: string) => boolean,
    messages: StageUiMessages,
  ) {
    const keep = new Set<string>();
    for (const [id, node] of nodes) {
      const asset = node.frameAsset,
        render = renders.get(id);
      if (
        !asset ||
        !node.visual.visible ||
        !render?.setFrame ||
        !enabled(id) ||
        !validFrameAsset(asset)
      )
        continue;
      const sources = asset.types.map((type) => {
        const visual = resolve?.(type)?.defaultVisual;
        return visual?.renderType === "image" ? visual.src : undefined;
      });
      const key = JSON.stringify([asset, sources]);
      keep.add(id);
      const item = items.get(id);
      if (item?.render === render && item.key === key) continue;
      item?.dispose();
      items.set(id, load(asset, render, sources, key, messages));
    }
    for (const [id, item] of items)
      if (!keep.has(id)) {
        item.dispose();
        items.delete(id);
      }
  }
  return {
    sync,
    count: () => items.size,
    active: () => [...items].some(([id, item]) => item.active() && rate(id) > 0),
    advance(seconds: number, seeking: boolean) {
      for (const [id, item] of items) item.advance(seconds * rate(id), seeking);
    },
    clear() {
      for (const item of items.values()) item.dispose();
      items.clear();
    },
  };
}
