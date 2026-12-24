import type { DeepReadonly, DocumentCommandExecutionResult } from "../commands/types";
import {
  MaterialCategory,
  type MaterialItem,
  type EditorDocument,
  type NodeInstance,
  type MotionEntry,
} from "../types/schema";
import { parseEditorDocumentJson } from "../utils/editorDocumentCodec";
import { cloneMaterialItem } from "./materialContract";
import { hasMotionPart, inspectSvg, SVG_DATA_PREFIX } from "./svgImport";
import { DEFAULT_MATERIAL_ICON_URLS } from "./builtin";
import { validFrameAsset } from "./frameAsset";
import { validSvgPart } from "./svgPart";
import { effectKey, motionEffects } from "../runtime/customEffect";

type Catalog = readonly DeepReadonly<MaterialItem>[];
type Nodes = readonly DeepReadonly<NodeInstance>[];
export const PROJECT_PACKAGE_LIMIT = 32 * 1024 * 1024;
const builtinUrls = {
  ...DEFAULT_MATERIAL_ICON_URLS,
  chillerOff: DEFAULT_MATERIAL_ICON_URLS.chiller + "#panel-off",
};
const format = "ek-project/1";
export function materialDependencies(
  m: DeepReadonly<Pick<MaterialItem, "frameAsset" | "bitmapLayers">>,
) {
  return [...(m.bitmapLayers ?? []).map((l) => l.type), ...(m.frameAsset?.types ?? [])];
}
type Library = readonly DeepReadonly<MotionEntry>[];
export function entryStateImageRefs(entry: DeepReadonly<Pick<NodeInstance, "motion">>) {
  return (entry.motion?.styles ?? []).flatMap((rule) =>
    rule.stateImage ? [rule.stateImage] : rule.panelVisible === false ? ["chiller"] : [],
  );
}
export function nodeMaterialRefs(node: Nodes[number]) {
  return [node.type, ...materialDependencies(node), ...entryStateImageRefs(node)];
}
function collect(nodes: Nodes, catalog: Catalog, library: Library = []) {
  const byType = new Map(catalog.map((m) => [m.type, m]));
  const required = new Set(nodes.flatMap(nodeMaterialRefs));
  for (const entry of library) {
    required.add(entry.type);
    for (const type of entryStateImageRefs(entry)) required.add(type);
  }
  required.delete("pipe_path");
  required.delete("connection_route");
  const materials: MaterialItem[] = [];
  for (const type of required) {
    const m = byType.get(type);
    if (!m) continue;
    materials.push(cloneMaterialItem(m));
    for (const child of materialDependencies(m)) required.add(child);
  }
  return { materials, required: [...required] };
}

export function preflightProjectMaterials(nodes: Nodes, catalog: Catalog, library: Library = []) {
  const { required } = collect(nodes, catalog, library);
  const byType = new Map(catalog.map((m) => [m.type, m]));
  const issues = required.filter((t) => {
    const visual = byType.get(t)?.defaultVisual;
    return (
      !visual || ((visual.renderType === "image" || visual.renderType === "svg") && !visual.src)
    );
  });
  const registered = new Set(motionEffects().map(effectKey));
  for (const node of nodes) {
    const custom = node.motion?.custom;
    if (custom && !registered.has(effectKey(custom)))
      issues.push(node.id + "/" + effectKey(custom));
    const target = node.motion?.rotation?.target;
    if (
      target &&
      target.kind !== "marker" &&
      !hasMotionPart(node, byType.get(node.type), target, catalog)
    )
      issues.push(node.id + "/" + target.partId + "@" + target.version);
  }
  return issues;
}

function images(m: MaterialItem, map: (src: string) => string) {
  const v = m.defaultVisual;
  if (m.thumbnail) m.thumbnail = map(m.thumbnail);
  if (v.src) v.src = map(v.src);
  if (v.panelOffSrc) v.panelOffSrc = map(v.panelOffSrc);
  const s = m.impeller?.svg;
  if (s) {
    s.before = map(s.before);
    s.rotor = map(s.rotor);
    if (s.between) s.between = s.between.map(map);
    s.after = map(s.after);
  }
}

export function collectMaterialSources(material: DeepReadonly<MaterialItem>): string[] {
  const sources: string[] = [];
  const v = material.defaultVisual;
  if (material.thumbnail) sources.push(material.thumbnail);
  if (v.src) sources.push(v.src);
  if (v.panelOffSrc) sources.push(v.panelOffSrc);
  const s = material.impeller?.svg;
  if (s) {
    sources.push(s.before, s.rotor, ...(s.between ?? []), s.after);
  }
  return sources;
}

export function isUnsafeUnderlaySrc(underlay: string): boolean {
  try {
    const url = new URL(underlay, "https://underlay.invalid");
    if (
      url.username ||
      url.password ||
      ["file:", "data:", "javascript:", "blob:"].includes(url.protocol)
    ) {
      return true;
    }
  } catch {
    return true;
  }
  return /[?#\\]|(?:^|\/)\.\.(?:\/|$)/.test(underlay);
}

export function isUnsafeConnectionBaseUrl(baseUrl: string): boolean {
  try {
    const url = new URL(baseUrl, "https://connection.invalid");
    if (url.username || url.password || /[?#]/.test(baseUrl)) return true;
  } catch {
    return true;
  }
  return false;
}

export function isUnsafeEndpointPath(path: string): boolean {
  return /[?#]/.test(path);
}

function portableDocument(doc: EditorDocument) {
  const decoded = parseEditorDocumentJson(JSON.stringify(doc));
  if (!decoded.ok) throw new Error(decoded.error);
  const underlay = decoded.value.canvas.underlay?.src;
  if (underlay && isUnsafeUnderlaySrc(underlay)) throw new Error("canvas.underlay.src");
  for (const c of Object.values(decoded.value.dataSources.connections)) {
    if (isUnsafeConnectionBaseUrl(c.baseUrl)) throw new Error("connections/" + c.id + "/baseUrl");
    c.auth = { kind: "none" };
    c.headers = {};
    for (const endpoint of Object.values(c.deviceEndpoints ?? {})) {
      if (isUnsafeEndpointPath(endpoint.path)) throw new Error("connections/" + c.id + "/path");
      for (const param of endpoint.parameters) delete param.defaultValue;
    }
  }
  return decoded.value;
}
export async function exportProjectPackage(
  doc: EditorDocument,
  catalog: Catalog,
  read?: (src: string) => Promise<string>,
) {
  const document = portableDocument(doc);
  const { materials, required } = collect(document.nodes, catalog, document.canvas.motion?.library);
  const refs = new Map<string, string>();
  let remaining = PROJECT_PACKAGE_LIMIT;
  const resources: string[] = [];
  for (const m of materials) {
    const sources = new Set<string>();
    images(m, (s) => {
      sources.add(s);
      return s;
    });
    for (const src of sources) {
      if (refs.has(src)) continue;
      const builtin = Object.entries(builtinUrls).find(([, url]) => url === src);
      const value = builtin
        ? "builtin/" + builtin[0]
        : src.startsWith(SVG_DATA_PREFIX) || (!read && src.startsWith("data:image/png;base64,"))
          ? src
          : read
            ? await read(src)
            : src;
      let index = resources.indexOf(value);
      if (index < 0) {
        if ((remaining -= value.length) < 0) throw new Error("Project > 32 MiB");
        index = resources.push(value) - 1;
      }
      refs.set(src, "images/" + index);
    }
    images(m, (s) => refs.get(s)!);
  }
  const file = JSON.stringify({ format, required, document, materials, resources });
  openProjectPackage(file);
  return file;
}

function keys(value: object, allowed: string) {
  const set = new Set(allowed.split(" "));
  return Object.keys(value).every((k) => set.has(k));
}
function validateParts(m: MaterialItem) {
  const p = m.impeller;
  const svg = p?.svg;
  const feedback = p?.feedback;
  const layers = m.bitmapLayers;
  const basic = "partId version pivotX pivotY radius";
  if (
    (m.valveHandle && !keys(m.valveHandle, basic)) ||
    (p &&
      (!keys(p, basic + " bitmap svg tilt aspect rpm direction feedback") ||
        (p.bitmap !== undefined && p.bitmap !== true) ||
        (p.direction !== undefined && !["clockwise", "counterclockwise"].includes(p.direction)))) ||
    (feedback &&
      (!keys(feedback, "device propertyId running offline") ||
        (feedback.device &&
          (!keys(feedback.device, "connectionId deviceId") ||
            typeof feedback.device.deviceId !== "string" ||
            typeof feedback.device.connectionId !== "string")) ||
        (feedback.propertyId !== undefined && typeof feedback.propertyId !== "string") ||
        [feedback.running, feedback.offline].some(
          (v) => v !== undefined && !["string", "number", "boolean"].includes(typeof v),
        ))) ||
    (svg &&
      (!keys(svg, "name before rotor between after definition") ||
        typeof svg.name !== "string" ||
        (svg.between && (!Array.isArray(svg.between) || svg.between.length > 16)))) ||
    (layers &&
      (layers.length !== 3 ||
        new Set(layers.map((l) => l.role)).size !== 3 ||
        new Set(layers.map((l) => l.type)).size !== 3 ||
        layers.some(
          (l) =>
            Object.keys(l).length !== 4 ||
            !["base", "blade", "cover"].includes(l.role) ||
            typeof l.type !== "string" ||
            !l.type.trim() ||
            typeof l.visible !== "boolean" ||
            !Number.isFinite(l.opacity) ||
            l.opacity < 0 ||
            l.opacity > 1,
        )))
  )
    throw new Error("materials/" + m.type + " parts");
}
function validatePng(raw: string, path: string) {
  let hasPixels = false;
  for (let at = 8; at + 12 <= raw.length; ) {
    const length = [...raw.slice(at, at + 4)].reduce((n, c) => n * 256 + c.charCodeAt(0), 0);
    const tag = raw.slice(at + 4, at + 8);
    if (
      ![
        "IHDR",
        "IDAT",
        "PLTE",
        "tRNS",
        "sRGB",
        "gAMA",
        "cHRM",
        "pHYs",
        "bKGD",
        "sBIT",
        "IEND",
      ].includes(tag) ||
      (tag === "IHDR" && at !== 8)
    )
      throw new Error(path + " " + tag);
    at += 12 + length;
    if (tag === "IDAT" && length) hasPixels = true;
    if (tag === "IEND" && length === 0 && at === raw.length && hasPixels) return;
  }
  throw new Error(path + " PNG");
}
function resource(value: string, path: string, budget: { pixels: number }) {
  if (typeof value !== "string" || value.length > 8 * 1024 * 1024) throw new Error(path);
  const builtin = Object.entries(builtinUrls).find(([key]) => value === "builtin/" + key);
  if (builtin) return builtin[1];
  if (value.startsWith(SVG_DATA_PREFIX)) {
    const svg = inspectSvg(decodeURIComponent(value.slice(SVG_DATA_PREFIX.length)));
    if (svg.preview === value && (budget.pixels -= svg.size.width * svg.size.height) >= 0)
      return value;
  }
  if (/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(value)) {
    const raw = atob(value.slice(value.indexOf(",") + 1));
    validatePng(raw, path);
    const size = (i: number) =>
      [...raw.slice(i, i + 4)].reduce((n, c) => n * 256 + c.charCodeAt(0), 0);
    if (
      size(8) === 13 &&
      raw.slice(12, 16) === "IHDR" &&
      raw.slice(-8, -4) === "IEND" &&
      size(16) > 0 &&
      size(20) > 0 &&
      size(16) * size(20) <= 16777216 &&
      (budget.pixels -= size(16) * size(20)) >= 0
    )
      return value;
  }
  throw new Error(path);
}

function decodeManifest(text: string) {
  if (
    text.length > PROJECT_PACKAGE_LIMIT ||
    new TextEncoder().encode(text).length > PROJECT_PACKAGE_LIMIT
  )
    throw new Error("Project > 32 MiB");
  const input = JSON.parse(text) as {
    format: string;
    document: EditorDocument;
    required: string[];
    materials: MaterialItem[];
    resources: string[];
  };
  if (
    input.format !== format ||
    !Array.isArray(input.resources) ||
    !Array.isArray(input.materials) ||
    input.materials.length > 4096 ||
    input.resources.length > 4096
  )
    throw new Error("Project format");
  const document = portableDocument(input.document);
  if (
    input.resources.some((v) => typeof v !== "string") ||
    new Set(input.resources).size !== input.resources.length
  )
    throw new Error("Project resources");
  const { required, materials } = collect(
    document.nodes,
    input.materials,
    document.canvas.motion?.library,
  );
  if (
    JSON.stringify({ format, required, document, materials, resources: input.resources }) !==
    JSON.stringify(input)
  )
    throw new Error("Project manifest");
  return { document, materials, resources: input.resources };
}

function restoreImages(materials: MaterialItem[], encoded: string[]) {
  const budget = { pixels: 64 * 1024 * 1024 };
  const resources = encoded.map((v, i) => resource(v, "images/" + i, budget));
  const used = new Set<string>();
  let remaining = 64 * 1024 * 1024;
  for (const m of materials) {
    const v = m.defaultVisual;
    if (
      !m.type.trim() ||
      !m.name.trim() ||
      typeof m.thumbnail !== "string" ||
      !Object.values(MaterialCategory).includes(m.category) ||
      !["image", "svg", "rect", "circle", "polygon", "text", "pipe_path"].includes(v.renderType) ||
      !Number.isFinite(v.width) ||
      !Number.isFinite(v.height) ||
      v.width <= 0 ||
      v.height <= 0 ||
      (m.frameAsset && !validFrameAsset(m.frameAsset)) ||
      (m.impeller?.svg?.definition && !validSvgPart(m.impeller.svg.definition))
    )
      throw new Error("materials/" + m.type);
    validateParts(m);
    images(m, (path) => {
      const i = Number(path.slice(7));
      const src = resources[i];
      if (!src || path !== "images/" + i || (remaining -= src.length) < 0)
        throw new Error("materials/" + m.type + " image");
      used.add(path);
      return src;
    });
  }
  if (used.size !== resources.length) throw new Error("Unused resource");
}
export function openProjectPackage(text: string) {
  const { document, materials, resources } = decodeManifest(text);
  restoreImages(materials, resources);
  return {
    document,
    materials,
    issues: preflightProjectMaterials(document.nodes, materials, document.canvas.motion?.library),
  };
}

/** The shell snapshots host image URLs as static PNGs without retaining signed URLs. */
export async function readProjectImage(src: string) {
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.src = src;
  await image.decode();
  if (image.naturalWidth * image.naturalHeight > 16777216) throw new Error("Image > 16 MP");
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas");
  ctx.drawImage(image, 0, 0);
  return canvas.toDataURL("image/png");
}

export async function importProjectFile(
  file: File,
  editor: {
    importDocument: (doc: EditorDocument) => DocumentCommandExecutionResult;
    setMaterials: (items: Catalog) => boolean;
  },
  catalog: () => Catalog,
  confirm: () => boolean,
  remember: (items: MaterialItem[]) => void,
  select: (ids: string[]) => void,
) {
  if (file.size > PROJECT_PACKAGE_LIMIT) throw new Error("Project > 32 MiB");
  const { document, materials } = openProjectPackage(await file.text());
  const seen = new Set<string>();
  for (const m of materials) {
    const pngs: string[] = [];
    images(m, (src) => {
      if (src.startsWith("data:image/png;") && !seen.has(src)) {
        pngs.push(src);
        seen.add(src);
      }
      return src;
    });
    for (const src of pngs) {
      const image = new Image();
      image.src = src;
      try {
        await image.decode();
      } catch {
        throw new Error("materials/" + m.type + " PNG");
      }
    }
  }
  const types = new Set(materials.map((m) => m.type));
  const merged = [...materials, ...catalog().filter((m) => !types.has(m.type))];
  const issues = preflightProjectMaterials(document.nodes, merged, document.canvas.motion?.library);
  if (!confirm()) return;
  const result = editor.importDocument(document);
  if (result.status === "failed") throw new Error(result.message);
  editor.setMaterials(merged);
  remember(materials);
  const affected = document.nodes.filter(
    (n) =>
      nodeMaterialRefs(n).some((t) => issues.includes(t)) ||
      issues.some((t) => t.startsWith(n.id + "/")),
  );
  if (affected.length) {
    select([affected[0]!.id]);
    issues.push(...affected.map((n) => n.name + " (" + n.id + ")"));
  }
  return issues;
}
