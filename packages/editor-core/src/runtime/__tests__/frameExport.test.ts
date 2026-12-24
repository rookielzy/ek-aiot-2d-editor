import { vi, it, expect } from "vitest";
import { unzipSync } from "fflate";
import { exportFrames } from "../frameExport";

const request = {
  source: "simulation",
  at: 250,
  pixelRatio: 1,
  frames: [{ at: 0, frame: { nodeBindingValues: {}, pipeBindingValues: {}, feedbackIssues: {} } }],
  signal: new AbortController().signal,
} as const;
const settings = { format: "zip", end: 1000, fps: 4, loops: 2 } as const;

it("samples a finite half-open simulation window into a repeatable numbered archive", async () => {
  const run = async () =>
    new Uint8Array(
      await (
        await exportFrames(request, settings, async ({ at }) => new Blob([String(at)]))
      ).arrayBuffer(),
    );
  const bytes = await run();
  expect(await run()).toEqual(bytes);
  const files = unzipSync(bytes);
  expect(Object.keys(files)).toEqual(["000001.png", "000002.png", "000003.png", "animation.json"]);
  expect(
    Object.values(files)
      .slice(0, 3)
      .map((b) => new TextDecoder().decode(b)),
  ).toEqual(["250", "500", "750"]);
});
it("rejects unbounded windows and stops after cancellation", async () => {
  const abort = new AbortController();
  const times: number[] = [];
  const capture = async ({ at }: { at: number }) => {
    times.push(at);
    return new Blob(["a"]);
  };
  for (const end of [Infinity, 250, 1e6])
    await expect(
      exportFrames(request, { ...settings, end }, async () => {
        throw Error("unexpected capture");
      }),
    ).rejects.toThrow(RangeError);
  await expect(
    exportFrames({ ...request, signal: abort.signal }, settings, capture, () => abort.abort()),
  ).rejects.toMatchObject({ name: "AbortError" });
  expect(times).toEqual([250]);
});

it("encodes opaque GIF frames with one extra loop and releases every bitmap", async () => {
  const close = vi.fn();
  vi.stubGlobal("createImageBitmap", async () => ({ width: 2, height: 1, close }));
  const context: Partial<CanvasRenderingContext2D> = {
    drawImage() {},
    getImageData: () =>
      ({
        width: 2,
        height: 1,
        colorSpace: "srgb",
        data: new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255]),
      }) as ImageData,
  };
  const canvas = vi
    .spyOn(HTMLCanvasElement.prototype, "getContext")
    .mockReturnValue(context as CanvasRenderingContext2D);
  try {
    const gif = await exportFrames(
      request,
      { ...settings, format: "gif" },
      async () => new Blob(["a"]),
    );
    const data = String.fromCharCode(...new Uint8Array(await gif.arrayBuffer()));
    expect(data.startsWith("GIF89a\x02\0\x01\0")).toBe(true);
    expect(data).toContain("NETSCAPE2.0\x03\x01\x01\0");
    expect(data.split("\x21\xf9\x04")).toHaveLength(4);
    expect(close).toHaveBeenCalledTimes(3);
  } finally {
    canvas.mockRestore();
    vi.unstubAllGlobals();
  }
});

it("offers image alternatives when video encoding is unavailable without capturing", async () => {
  const capture = vi.fn(async () => new Blob(["png"]));
  for (const format of ["webm", "mp4"] as const)
    await expect(exportFrames(request, { ...settings, format }, capture)).rejects.toThrow(
      new RegExp(format + ".*PNG ZIP.*GIF", "i"),
    );
  expect(capture).not.toHaveBeenCalled();
});

it("counts repeated video frames against the budget before capture", async () => {
  const capture = vi.fn(async () => new Blob(["png"]));
  await expect(
    exportFrames(request, { ...settings, format: "webm", loops: 201 }, capture),
  ).rejects.toThrow(RangeError);
  expect(capture).not.toHaveBeenCalled();
});

it("closes an oversized decoded video frame before starting the encoder", async () => {
  const close = vi.fn();
  vi.stubGlobal("VideoEncoder", class {});
  vi.stubGlobal("VideoFrame", class {});
  vi.stubGlobal("createImageBitmap", async () => ({ width: 4000, height: 2001, close }));
  try {
    await expect(
      exportFrames(
        { ...request, transparent: true },
        { ...settings, format: "mp4" },
        async ({ transparent }) => {
          expect(transparent).toBe(false);
          return new Blob(["png"]);
        },
      ),
    ).rejects.toThrow(RangeError);
    expect(close).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllGlobals();
  }
});
