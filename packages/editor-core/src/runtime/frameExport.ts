// eslint-disable-next-line @typescript-eslint/triple-slash-reference -- Source consumers need this ambient script, which is not an importable module.
/// <reference path="../gifenc.d.ts" />
import type { ExportPngOptions } from "../stage/createStage/publicTypes";
type Simulation = Extract<ExportPngOptions, { source: "simulation" }>;
export type FrameSettings = {
  format: "zip" | "gif" | "webm" | "mp4";
  end: number;
  fps: number;
  loops: number;
};
export async function exportFrames(
  request: Simulation,
  settings: FrameSettings,
  capture: (request: Simulation) => Promise<Blob>,
  progress?: (done: number, total: number) => void,
): Promise<Blob> {
  const { format, end, fps, loops } = settings;
  const start = request.at;
  const count = Math.ceil(((end - start) * fps) / 1000);

  if (
    request.source !== "simulation" ||
    !request.frames.length ||
    ![start, end, fps, loops].every(Number.isSafeInteger) ||
    start < 0 ||
    end <= start ||
    end > 86400000 ||
    fps < 1 ||
    fps > 50 ||
    loops < 1 ||
    loops > 65535 ||
    count > 600 ||
    ![1, 2, 3].includes(request.pixelRatio)
  )
    throw new RangeError("0–86400000 ms · 1–50 fps · 1–65535 loops · ≤600 frames");
  const { signal } = request;
  signal?.throwIfAborted();
  let bytes = 0;
  const batch = {};
  async function captureFrame(i: number) {
    signal?.throwIfAborted();
    const blob = await capture({
      ...request,
      batch,
      transparent: format === "zip" && request.transparent,
      maxPixels: 8_000_000,
      at: start + (i * 1000) / fps,
    });
    signal?.throwIfAborted();
    bytes += blob.size;
    if (!blob.size || bytes > 128 * 1024 * 1024) throw new RangeError("PNG · 0–128 MiB");

    return blob;
  }
  if (format === "webm" || format === "mp4") {
    if (count * loops > 600) throw new RangeError("≤600 frames");
    let capturedError: unknown;
    const captureVideoFrame = async (i: number) => {
      try {
        return await captureFrame(i);
      } catch (error) {
        capturedError = error;
        throw error;
      }
    };
    try {
      if (
        typeof VideoEncoder === "undefined" ||
        typeof VideoFrame === "undefined" ||
        typeof createImageBitmap === "undefined"
      )
        throw Error("WebCodecs");
      const { encodeVideo } = await import("./videoExport");
      return await encodeVideo(
        format,
        end - start,
        fps,
        count,
        loops,
        captureVideoFrame,
        signal,
        progress,
      );
    } catch (error) {
      signal?.throwIfAborted();
      if (error instanceof RangeError || (capturedError !== undefined && error === capturedError))
        throw error;
      throw Error(
        format + " → PNG ZIP / GIF · " + (error instanceof Error ? error.message : "WebCodecs"),
      );
    }
  }
  if (format !== "zip" && format !== "gif") throw new RangeError("PNG ZIP / GIF / WebM / MP4");
  const codec = format === "gif" ? await import("gifenc") : null;
  const gif = codec?.GIFEncoder();
  let size = "";
  const files: Record<string, Uint8Array> = {};
  for (let i = 0; i < count; i++) {
    const blob = await captureFrame(i);
    if (codec && gif) {
      const bitmap = await createImageBitmap(blob);
      const canvas = document.createElement("canvas");
      try {
        signal?.throwIfAborted();
        const { width, height } = bitmap;
        const dimensions = width + "x" + height;
        if (size && size !== dimensions) throw Error("GIF size changed");
        size = dimensions;
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw Error("GIF · Canvas 2D");
        ctx.drawImage(bitmap, 0, 0);
        const data = ctx.getImageData(0, 0, width, height).data;
        const palette = codec.quantize(data, 256);
        // Round cumulative boundaries to centiseconds to avoid timing drift.
        const until = Math.min(end - start, ((i + 1) * 1000) / fps);
        const delay = 10 * Math.max(1, Math.round(until / 10) - Math.round((i * 100) / fps));
        gif.writeFrame(codec.applyPalette(data, palette), width, height, {
          palette,
          delay,
          repeat: loops === 1 ? -1 : loops - 1,
        });
        if (gif.bytesView().length > 128 * 1024 * 1024) throw new RangeError("GIF · 128 MiB");
      } finally {
        bitmap.close();
        canvas.width = canvas.height = 0;
      }
    } else
      files[String(i + 1).padStart(6, "0") + ".png"] = new Uint8Array(await blob.arrayBuffer());
    signal?.throwIfAborted();
    progress?.(i + 1, count);
  }
  signal?.throwIfAborted();
  if (gif) {
    gif.finish();
    return new Blob([new Uint8Array(gif.bytesView())], { type: "image/gif" });
  }
  files["animation.json"] = new Uint8Array(
    new TextEncoder().encode(JSON.stringify({ start, end, fps, loops })),
  );
  const { zipSync } = await import("fflate");
  signal?.throwIfAborted();
  return new Blob([new Uint8Array(zipSync(files, { level: 0, mtime: new Date(2000, 0, 1) }))], {
    type: "application/zip",
  });
}
