import {
  BufferTarget,
  canEncodeVideo,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  VideoSample,
  VideoSampleSource,
  WebMOutputFormat,
} from "mediabunny";

export async function encodeVideo(
  format: "webm" | "mp4",
  durationMs: number,
  fps: number,
  count: number,
  loops: number,
  capture: (index: number) => Promise<Blob>,
  signal?: AbortSignal,
  progress?: (done: number, total: number) => void,
): Promise<Blob> {
  const target = new BufferTarget();
  const limit = 128 * 1024 * 1024;
  target.onwrite = (_, end) => {
    if (end > limit) throw new RangeError(format + " · 128 MiB");
  };
  const output = new Output({
    format: format === "webm" ? new WebMOutputFormat() : new Mp4OutputFormat(),
    target,
  });
  let source: VideoSampleSource | undefined;
  const total = count * loops;
  try {
    for (let i = 0; i < total; i++) {
      const index = i % count;
      const bitmap = await createImageBitmap(await capture(index));
      try {
        signal?.throwIfAborted();
        if (bitmap.width * bitmap.height > 8_000_000) throw new RangeError(format + " · 8 MP");
        if (!source) {
          const { width, height } = bitmap;
          const options = { width, height, quality: QUALITY_HIGH };
          const codec =
            format === "mp4" ? "avc" : (await canEncodeVideo("vp9", options)) ? "vp9" : "vp8";
          if (!(await canEncodeVideo(codec, options)))
            throw Error(codec + " · " + width + "×" + height);
          source = new VideoSampleSource({ codec, quality: QUALITY_HIGH });
          output.addVideoTrack(source);
          await output.start();
        }
        signal?.throwIfAborted();
        // Use absolute boundaries so a partial last frame never lengthens the next loop.
        const offset = Math.floor(i / count) * durationMs;
        const start = (index * 1000) / fps;
        const end = Math.min(durationMs, ((index + 1) * 1000) / fps);
        const sample = new VideoSample(bitmap, {
          timestamp: (offset + start) / 1000,
          duration: (end - start) / 1000,
        });
        try {
          await source.add(sample, { keyFrame: index === 0 });
        } finally {
          sample.close();
        }
      } finally {
        bitmap.close();
      }
      signal?.throwIfAborted();
      progress?.(i + 1, total);
    }
    signal?.throwIfAborted();
    await output.finalize();
    signal?.throwIfAborted();
    return new Blob([target.buffer!], { type: "video/" + format });
  } catch (error) {
    await output.cancel();
    signal?.throwIfAborted();
    throw error;
  }
}
