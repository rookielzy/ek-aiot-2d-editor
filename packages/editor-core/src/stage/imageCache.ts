import type Konva from "konva";

export type StageImage = HTMLImageElement | HTMLCanvasElement;
type Entry = {
  owners: Set<Konva.Group>;
  image?: StageImage;
  promise?: Promise<StageImage>;
  cancel?: () => void;
};

export class CoverBudgetError extends Error {}

const budget = 64 * 1024 * 1024;

// Opaque URLs (including blob URLs) may also contain GIF or WebP.
function needsCover(src: string) {
  return !(
    /^data:image\/(png|jpeg|svg\+xml|bmp)[;,]/i.test(src) ||
    /\.(png|jpe?g|svg|bmp)$/i.test(src.split(/[?#]/, 1)[0]!)
  );
}

export type ImageCacheHandle = ReturnType<typeof createImageCache>;

export function createImageCache() {
  const entries = new Map<string, Entry>();
  let bytes = 0;

  function getCachedImage(src: string, owner: Konva.Group) {
    const entry = entries.get(src);
    entry?.owners.add(owner);
    return entry?.image;
  }

  function loadHtmlImage(src: string, owner: Konva.Group): Promise<StageImage> {
    const entry: Entry = entries.get(src) ?? { owners: new Set() };
    entry.owners.add(owner);
    if (entry.promise) return entry.promise;
    entries.set(src, entry);
    entry.promise = new Promise((resolve, reject) => {
      const img = new globalThis.Image();
      img.decoding = "async";
      img.crossOrigin = "anonymous";
      function finish(detach: boolean) {
        img.onload = img.onerror = null;
        if (detach) img.removeAttribute("src");
        entry.cancel = undefined;
      }
      function fail(reason = new Error("Image unavailable")) {
        finish(true);
        entries.delete(src);
        reject(reason);
      }
      entry.cancel = img.onerror = () => fail();
      img.onload = () => {
        if (!needsCover(src)) {
          finish(false);
          entry.image = img;
          resolve(img);
          return;
        }
        const w = img.naturalWidth,
          h = img.naturalHeight;
        const size = w * h * 4;
        if (!size) return fail();
        if (bytes + size > budget) return fail(new CoverBudgetError());
        const cover = document.createElement("canvas");
        cover.width = w;
        cover.height = h;
        try {
          const ctx = cover.getContext("2d");
          if (!ctx) return fail();
          ctx.drawImage(img, 0, 0);
        } catch {
          return fail();
        }
        finish(true);
        bytes += size;
        entry.image = cover;
        resolve(cover);
      };
      img.src = src;
    });
    return entry.promise;
  }

  function prune(all = false) {
    for (const [src, entry] of entries) {
      for (const owner of entry.owners) if (!owner.getStage()) entry.owners.delete(owner);
      if (!all && entry.owners.size) continue;
      entry.cancel?.();
      if (entry.image instanceof HTMLCanvasElement) {
        bytes -= entry.image.width * entry.image.height * 4;
        entry.image.width = 0;
      }
      entries.delete(src);
    }
  }
  function pending() {
    return [...entries.values()].flatMap((entry) =>
      !entry.image && entry.promise ? [entry.promise] : [],
    );
  }
  return { getCachedImage, loadHtmlImage, prune, pending };
}

export function loadLayers(
  cache: Pick<ImageCacheHandle, "getCachedImage" | "loadHtmlImage">,
  owner: Konva.Group,
  sources: readonly string[],
  show: (images: StageImage[]) => void,
  fail: (error: Error) => void,
) {
  const cached = sources.map((src) => cache.getCachedImage(src, owner));
  if (cached.every((img) => img !== undefined)) show(cached);
  else void Promise.all(sources.map((src) => cache.loadHtmlImage(src, owner))).then(show, fail);
}
