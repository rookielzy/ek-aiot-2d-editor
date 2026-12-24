import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { exportFrames } from "../frameExport";

type AddedFrame = {
  timestamp: number;
  duration: number;
  keyFrame: boolean | undefined;
};

const state = vi.hoisted(() => ({
  canEncode: vi.fn<(codec: string, options: unknown) => Promise<boolean>>(),
  start: vi.fn<() => Promise<void>>(),
  finalize: vi.fn<() => Promise<void>>(),
  cancel: vi.fn<() => Promise<void>>(),
  add: vi.fn<(sample: unknown, options?: { keyFrame?: boolean }) => Promise<void>>(),
  formats: [] as string[],
  codecs: [] as string[],
  frames: [] as AddedFrame[],
  sampleCloses: 0,
  targetRef: {
    current: null as {
      onwrite: ((start: number, end: number) => void) | null;
      buffer: ArrayBuffer | null;
    } | null,
  },
}));

vi.mock("mediabunny", () => {
  class BufferTarget {
    onwrite: ((start: number, end: number) => void) | null = null;
    buffer: ArrayBuffer | null = null;
    constructor() {
      state.targetRef.current = this;
    }
  }
  class WebMOutputFormat {
    readonly kind = "webm";
  }
  class Mp4OutputFormat {
    readonly kind = "mp4";
  }
  class Output {
    private target: BufferTarget;
    constructor(options: { format: { kind: string }; target: BufferTarget }) {
      state.formats.push(options.format.kind);
      this.target = options.target;
    }
    addVideoTrack() {}
    async start() {
      await state.start();
    }
    async finalize() {
      await state.finalize();
      this.target.buffer = new Uint8Array([1, 2, 3, 4]).buffer;
    }
    async cancel() {
      await state.cancel();
    }
  }
  class VideoSample {
    readonly timestamp: number;
    readonly duration: number;
    constructor(_source: unknown, init: { timestamp: number; duration: number }) {
      this.timestamp = init.timestamp;
      this.duration = init.duration;
    }
    close() {
      state.sampleCloses += 1;
    }
  }
  class VideoSampleSource {
    constructor(options: { codec: string }) {
      state.codecs.push(options.codec);
    }
    async add(sample: VideoSample, options?: { keyFrame?: boolean }) {
      state.frames.push({
        timestamp: sample.timestamp,
        duration: sample.duration,
        keyFrame: options?.keyFrame,
      });
      await state.add(sample, options);
    }
  }
  return {
    BufferTarget,
    Mp4OutputFormat,
    Output,
    QUALITY_HIGH: "high",
    VideoSample,
    VideoSampleSource,
    WebMOutputFormat,
    canEncodeVideo: (codec: string, options: unknown) => state.canEncode(codec, options),
  };
});

const request = {
  source: "simulation",
  at: 250,
  pixelRatio: 1,
  frames: [{ at: 0, frame: { nodeBindingValues: {}, pipeBindingValues: {}, feedbackIssues: {} } }],
  signal: new AbortController().signal,
} as const;

let bitmapCloses = 0;

beforeEach(() => {
  bitmapCloses = 0;
  state.sampleCloses = 0;
  state.formats = [];
  state.codecs = [];
  state.frames = [];
  state.targetRef.current = null;
  state.canEncode.mockReset().mockResolvedValue(true);
  state.start.mockReset().mockResolvedValue(undefined);
  state.finalize.mockReset().mockResolvedValue(undefined);
  state.cancel.mockReset().mockResolvedValue(undefined);
  state.add.mockReset().mockResolvedValue(undefined);
  vi.stubGlobal("VideoEncoder", class {});
  vi.stubGlobal("VideoFrame", class {});
  vi.stubGlobal("createImageBitmap", async () => ({
    width: 64,
    height: 32,
    close: () => {
      bitmapCloses += 1;
    },
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it("falls back from VP9 to VP8, clips the final frame, marks loop keyframes, and cleans up", async () => {
  state.canEncode.mockImplementation(async (codec) => codec === "vp8");
  const updates: Array<[number, number]> = [];
  const blob = await exportFrames(
    { ...request, transparent: true },
    { format: "webm", end: 900, fps: 4, loops: 2 },
    async ({ transparent }) => {
      expect(transparent).toBe(false);
      return new Blob(["png"]);
    },
    (done, total) => updates.push([done, total]),
  );

  expect(blob.type).toBe("video/webm");
  expect(state.formats).toEqual(["webm"]);
  expect(state.codecs).toEqual(["vp8"]);
  expect(state.canEncode.mock.calls.map(([codec]) => codec)).toEqual(["vp9", "vp8"]);
  expect(
    state.frames.map((f) => [
      Number(f.timestamp.toFixed(3)),
      Number(f.duration.toFixed(3)),
      f.keyFrame,
    ]),
  ).toEqual([
    [0, 0.25, true],
    [0.25, 0.25, undefined],
    [0.5, 0.15, undefined],
    [0.65, 0.25, true],
    [0.9, 0.25, undefined],
    [1.15, 0.15, undefined],
  ]);
  expect(updates).toEqual([
    [1, 6],
    [2, 6],
    [3, 6],
    [4, 6],
    [5, 6],
    [6, 6],
  ]);
  expect(bitmapCloses).toBe(6);
  expect(state.sampleCloses).toBe(6);
  expect(state.finalize).toHaveBeenCalledTimes(1);
  expect(state.cancel).not.toHaveBeenCalled();
});

it("encodes MP4 with AVC and suggests image alternatives when unsupported", async () => {
  const mp4 = await exportFrames(
    request,
    { format: "mp4", end: 750, fps: 4, loops: 1 },
    async () => new Blob(["png"]),
  );
  expect(mp4.type).toBe("video/mp4");
  expect(state.formats).toEqual(["mp4"]);
  expect(state.codecs).toEqual(["avc"]);

  state.canEncode.mockResolvedValue(false);
  await expect(
    exportFrames(
      request,
      { format: "mp4", end: 750, fps: 4, loops: 1 },
      async () => new Blob(["png"]),
    ),
  ).rejects.toThrow(/mp4 → PNG ZIP \/ GIF · avc · 64×32/);
  expect(state.start).toHaveBeenCalledTimes(1);
  expect(state.cancel).toHaveBeenCalledTimes(1);
  expect(bitmapCloses).toBe(3);
});

it("propagates capture errors directly without misleading format fallback hints", async () => {
  let calls = 0;
  await expect(
    exportFrames(request, { format: "webm", end: 1000, fps: 4, loops: 1 }, async () => {
      calls += 1;
      if (calls === 2) throw new Error("device-1 · CORS required");
      return new Blob(["png"]);
    }),
  ).rejects.toThrow(/^device-1 · CORS required$/);
  expect(state.cancel).toHaveBeenCalledTimes(1);
  expect(bitmapCloses).toBe(1);
  expect(state.sampleCloses).toBe(1);
});

it("enforces the 128 MiB output cap and preserves RangeError even if cancel fails", async () => {
  state.cancel.mockRejectedValue(new Error("cancel failed"));
  state.add.mockImplementationOnce(async () => {
    state.targetRef.current?.onwrite?.(0, 128 * 1024 * 1024 + 1);
  });

  await expect(
    exportFrames(
      request,
      { format: "mp4", end: 1000, fps: 4, loops: 1 },
      async () => new Blob(["png"]),
    ),
  ).rejects.toThrow(RangeError);
  expect(state.cancel).toHaveBeenCalledTimes(1);
  expect(bitmapCloses).toBe(1);
  expect(state.sampleCloses).toBe(1);
  expect(state.finalize).not.toHaveBeenCalled();
});

it("cancels encoding mid-stream, releases resources, and rejects changed frame dimensions", async () => {
  const abort = new AbortController();
  state.cancel.mockRejectedValueOnce(new Error("cancel failed"));
  await expect(
    exportFrames(
      { ...request, signal: abort.signal },
      { format: "webm", end: 1000, fps: 4, loops: 2 },
      async () => new Blob(["png"]),
      () => abort.abort(),
    ),
  ).rejects.toMatchObject({ name: "AbortError" });
  expect(state.cancel).toHaveBeenCalledTimes(1);
  expect(state.finalize).not.toHaveBeenCalled();
  expect(bitmapCloses).toBe(1);
  expect(state.sampleCloses).toBe(1);

  let index = 0;
  vi.stubGlobal("createImageBitmap", async () => ({
    width: index++ === 0 ? 64 : 128,
    height: 32,
    close: () => {
      bitmapCloses += 1;
    },
  }));
  await expect(
    exportFrames(
      request,
      { format: "webm", end: 1000, fps: 4, loops: 1 },
      async () => new Blob(["png"]),
    ),
  ).rejects.toThrow(/size changed/);
  expect(state.cancel).toHaveBeenCalledTimes(2);
  expect(bitmapCloses).toBe(3);
});
