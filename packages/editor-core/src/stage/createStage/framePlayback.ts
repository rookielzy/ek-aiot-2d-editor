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
    const images: HTMLImageElement[] = [];
    let used = 0,
      elapsed = 0,
      previous = -1,
      done = false,
      ready = false,
      failed = false;
    let warning: ReturnType<typeof badge> | undefined;
    function release() {
      render.setFrame?.();
      for (const img of images) {
        img.onload = img.onerror = null;
        img.removeAttribute("src");
      }
      images.length = 0;
      bytes -= used;
      used = 0;
    }
    function fail(reason: string) {
      failed = true;
      const index = images.length;
      release();
      warning = badge(render.group, { x: 0, y: 0 }, reason + " · " + index, "frame-warning");
      draw();
      clock();
    }
    function advance(seconds: number) {
      if (failed || done) return;
      elapsed += seconds * 1000;
      if (!ready) return;
      const sample = sampleFrame(asset, elapsed);
      done = sample.done;
      const i = sample.index;
      if (previous === i) return;
      previous = i;
      const img = images[asset.grid ? 0 : i]!;
      const { columns, rows } = asset.grid ?? { columns: 1, rows: 1 };
      const width = img.naturalWidth / columns,
        height = img.naturalHeight / rows;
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
      images.push(img);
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
          w !== images[0]!.naturalWidth ||
          h !== images[0]!.naturalHeight ||
          w % (asset.grid?.columns ?? 1) ||
          h % (asset.grid?.rows ?? 1)
        )
          return fail(labels.frameSize);
        const size = w * h * 4;
        if (bytes + size > budget) return fail(labels.frameBudget);
        used += size;
        bytes += size;
        if (images.length < sources.length) next();
        else {
          ready = true;
          advance(0);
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
      active: () => !done && !failed,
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
    advance(seconds: number) {
      for (const [id, item] of items) item.advance(seconds * rate(id));
    },
    clear() {
      for (const item of items.values()) item.dispose();
      items.clear();
    },
  };
}
