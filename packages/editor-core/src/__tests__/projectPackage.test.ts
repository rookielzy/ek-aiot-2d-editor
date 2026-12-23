import { expect, it } from "vitest";
import {
  registerLottieEffect,
  registerRiveEffect,
  inspectSvg,
  preflightProjectMaterials,
  createPasteNodesCommand,
  createHeadlessEditor,
  createAddNodeFromMaterialCommand,
  exportProjectPackage,
  openProjectPackage,
  sampleFrame,
} from "../index";
import { fanImages } from "./bitmapFixture";

const png =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
function fixture() {
  const catalog = fanImages.map((m) => ({
    ...m,
    thumbnail: png,
    defaultVisual: { ...m.defaultVisual, src: png },
  }));
  catalog[0]!.type = "@release/fan/2";
  const editor = createHeadlessEditor();
  for (const material of catalog.slice(0, 2))
    editor.execute(createAddNodeFromMaterialCommand({ material, dropWorld: { x: 0, y: 0 } }));
  const doc = editor.exportDocument();
  const frames = {
    types: ["wheel", "back"],
    fps: 2,
    start: 0,
    end: 1,
    cycles: 0,
    direction: "forward" as const,
    stop: "hold" as const,
  };
  doc.nodes[0]!.frameAsset = frames;
  doc.nodes[1]!.frameAsset = { ...frames, types: ["wheel"], grid: { columns: 2, rows: 1 } };
  return { doc, catalog };
}
it("reopens a pinned release with shared sequence and sprite resources offline", async () => {
  const { doc, catalog } = fixture();
  const file = await exportProjectPackage(doc, catalog);
  expect(file.split(png)).toHaveLength(2);
  expect(JSON.stringify(doc)).not.toContain(png);
  const opened = openProjectPackage(file);
  expect(opened.document).toEqual(doc);
  expect(opened.materials.map((m) => m.type).sort()).toEqual(["@release/fan/2", "back", "wheel"]);
  expect(opened.issues).toEqual([]);
  for (const n of opened.document.nodes) expect(sampleFrame(n.frameAsset!, 500).index).toBe(1);
});
it("preflights pasted versions synchronously and preserves unresolved instances", () => {
  const { doc, catalog } = fixture();
  const destination = createHeadlessEditor();
  const result = destination.execute(
    createPasteNodesCommand({
      nodes: doc.nodes,
      pasteCount: 0,
      materials: [{ ...catalog[0]!, type: "@release/fan/3" }, ...catalog.slice(1)],
    }),
  );
  expect(result).toMatchObject({
    status: "changed",
    output: { missingMaterialRefs: ["@release/fan/2"] },
  });
  expect(destination.exportDocument().nodes[0]?.type).toBe("@release/fan/2");
});
it("rejects disguised resources, extra part fields and inconsistent manifests", async () => {
  const { doc, catalog } = fixture();
  const file = await exportProjectPackage(doc, catalog);
  const invalid = JSON.parse(file);
  invalid.materials[0].impeller = {
    partId: "a",
    version: "1",
    pivotX: 1,
    pivotY: 2,
    radius: 3,
    snapshot: true,
  };
  for (const broken of [
    file.replace("images/0", "../0"),
    file.replace(png, "data:text/html,hello"),
    file.replace("wheel", "other"),
    JSON.stringify(invalid),
  ])
    expect(() => openProjectPackage(broken)).toThrow();
});
it("relinks missing resources only by exact identity and retains the SVG part package", async () => {
  const { doc, catalog } = fixture();
  const svg = inspectSvg(
    '<svg viewBox="0 0 30 30"><path id="wheel" d="M0 0L10 5H0Z"/></svg>',
  ).confirm("Fan", { index: 0, name: "Wheel" });
  const opened = openProjectPackage(
    await exportProjectPackage(doc, [...catalog.slice(0, 2), { ...svg, type: "wheel" }]),
  );
  expect(opened.materials.find((m) => m.type === "wheel")?.impeller).toEqual(svg.impeller);
  const missing = openProjectPackage(await exportProjectPackage(doc, catalog.slice(1)));
  expect(missing.issues).toEqual(["@release/fan/2"]);
  expect(
    preflightProjectMaterials(missing.document.nodes, [
      ...missing.materials,
      { ...catalog[0]!, type: "@release/fan/1" },
    ]),
  ).toEqual(missing.issues);
  expect(preflightProjectMaterials(missing.document.nodes, catalog)).toEqual([]);
});
it("strips credentials without touching the source", async () => {
  const { playbackDocument } = await import("./pipePlaybackFixture");
  const doc = playbackDocument(createHeadlessEditor().exportDocument());
  const conn = doc.dataSources.connections.station!;
  conn.auth = { kind: "bearer", credentialRef: "secret-ref" };
  conn.headers = { "X-Private": "secret-header" };
  const file = await exportProjectPackage(doc, []);
  expect(file).not.toContain("secret");
  expect(conn.auth.kind).toBe("bearer");
});
it("includes alternate state images and reports pasted template conflicts", async () => {
  const { playbackDocument } = await import("./pipePlaybackFixture");
  const doc = playbackDocument(createHeadlessEditor().exportDocument());
  const node = doc.nodes[0]!;
  node.type = "chiller";
  node.motionTemplate = { id: "linked", version: "2" };
  node.motion = {
    styles: [
      {
        enabled: true,
        id: "running",
        name: "Run",
        priority: 1,
        propertyId: "run",
        equals: true,
        stateImage: "wheel",
      },
    ],
  };
  const opened = openProjectPackage(await exportProjectPackage(doc, fixture().catalog));
  expect(opened.materials.map((m) => m.type)).toContain("wheel");
  const editor = createHeadlessEditor();
  expect(
    editor.execute(
      createPasteNodesCommand({ nodes: [node], dataSources: doc.dataSources, pasteCount: 0 }),
    ),
  ).toMatchObject({ output: { missingTemplateRefs: ["linked@2"] } });
});
it("rejects PNGs without image data, pixel bombs and signed underlays", async () => {
  const { doc, catalog } = fixture();
  const file = await exportProjectPackage(doc, catalog);
  const raw = atob(png.split(",")[1]!);
  for (const broken of [
    raw.slice(0, 33) + raw.slice(-12),
    raw.slice(0, 16) + "\x7f" + raw.slice(17),
  ]) {
    expect(() =>
      openProjectPackage(file.replace(png, "data:image/png;base64," + btoa(broken))),
    ).toThrow();
  }
  doc.canvas.underlay = {
    kind: "pdf",
    src: "//user:pass@host/a.pdf",
    page: 1,
    pageSize: { width: 100, height: 100 },
    width: 100,
    height: 100,
    opacity: 1,
    visible: true,
  };
  await expect(exportProjectPackage(doc, catalog)).rejects.toThrow("underlay.src");
});
it("reports a missing Rive version without packaging the host or losing bindings", async () => {
  const { doc, catalog } = fixture();
  const node = doc.nodes[0]!;
  node.motion = { custom: { id: "pump", version: "2", params: { speed: { propertyId: "rpm" } } } };
  const def = {
    id: "pump",
    version: "2",
    label: "PrivateRiveMachine",
    targets: [node.type],
    fields: [
      {
        key: "speed",
        input: "PrivateRPM",
        label: "RPM",
        initial: 0,
        min: 0,
        max: 100,
        bindable: true,
      },
    ],
    create() {
      throw Error("Unavailable");
    },
  };
  const off = registerRiveEffect(def);
  let file: string;
  try {
    file = await exportProjectPackage(doc, catalog);
    expect(file).not.toMatch(/PrivateRiveMachine|PrivateRPM|Unavailable/);
    expect(openProjectPackage(file).issues).toEqual([]);
  } finally {
    off();
  }
  const remove = registerRiveEffect({ ...def, version: "3" });
  try {
    const reopened = openProjectPackage(file);
    expect(reopened.document).toEqual(doc);
    expect(reopened.issues).toEqual([node.id + "/pump@2"]);
  } finally {
    remove();
  }
});

it("reopens Lottie bindings without the host resource and reports the exact missing version", async () => {
  const { doc, catalog } = fixture();
  const node = doc.nodes[0]!;
  node.motion = {
    custom: { id: "flow", version: "1", params: { progress: { propertyId: "level" } } },
  };
  const def = {
    id: "flow",
    version: "1",
    label: "Flow",
    targets: [node.type],
    playback: "progress" as const,
    json: JSON.stringify({
      v: "5.7.1",
      nm: "PrivateFlow",
      w: 30,
      h: 30,
      ip: 0,
      op: 30,
      fr: 30,
      layers: [{ ty: 4, shapes: [] }],
    }),
    create() {
      throw Error("Unexpected player");
    },
  };
  const off = registerLottieEffect(def);
  let file: string;
  try {
    file = await exportProjectPackage(doc, catalog);
    expect(file).not.toContain("PrivateFlow");
    expect(openProjectPackage(file).issues).toEqual([]);
  } finally {
    off();
  }
  expect(openProjectPackage(file).document).toEqual(doc);
  const remove = registerLottieEffect({ ...def, version: "2" });
  try {
    expect(openProjectPackage(file).issues).toEqual([node.id + "/flow@1"]);
  } finally {
    remove();
  }
});
