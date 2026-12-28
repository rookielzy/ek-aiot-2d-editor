import { bitmapSources, bitmapSource, type BitmapCatalog } from "./bitmapLayers";
import { cloneSvgPart, artworkKey, validSvgPart, type SvgPart } from "./svgPart";
import { createUuid } from "@ek-aiot/uuid";
import type { MaterialItem, RotationRule } from "../types/schema";
import { SaxesParser } from "saxes";

export const SVG_DATA_PREFIX = "data:image/svg+xml;charset=utf-8,";
export const SVG_MAX_BYTES = 1024 * 1024;
const geometry = new Set("path rect circle ellipse line polygon polyline".split(" "));
const attributes = new Set(
  "id display visibility x y width height rx ry r cx cy x1 y1 x2 y2 points d transform viewBox preserveAspectRatio fill fill-rule fill-opacity stroke stroke-width stroke-opacity stroke-linecap stroke-linejoin stroke-miterlimit opacity color".split(
    " ",
  ),
);

function dimensions(attrs: Record<string, string>) {
  const box = attrs.viewBox
    ?.trim()
    .split(/[\s,]+/)
    .map(Number);
  if (
    box &&
    (box.length !== 4 ||
      box.some((v) => !Number.isFinite(v) || Math.abs(v) > 1e6) ||
      box[2]! <= 0 ||
      box[3]! <= 0)
  )
    throw new Error("svg @viewBox");
  function size(key: "width" | "height", fallback: number) {
    const raw = attrs[key];
    const value = raw === undefined || raw === "100%" ? fallback : Number(raw.replace(/px$/, ""));
    if (!(value >= 1 && value <= 4096)) throw new Error("svg @" + key + " (1–4096 px)");
    attrs[key] = String(value);
    return value;
  }
  const width = size("width", box?.[2] ?? 300),
    height = size("height", box?.[3] ?? 150);
  if (width * height > 4194304) throw new Error("svg width × height > 4 MP");
  return { width, height };
}

type Shape = {
  tag: string;
  attrs: Record<string, string>;
  label: string;
  depth: number;
  start: number;
  end: number;
  children: Shape[];
};

function encode(shape: Shape, start: number, end: number): string {
  if (shape.tag !== "svg" && (shape.end < start || shape.start > end)) return "";
  const attrs = Object.entries(shape.attrs)
    .map(
      ([key, value]) =>
        " " +
        key +
        '="' +
        value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;") +
        '"',
    )
    .join("");
  return (
    "<" +
    shape.tag +
    attrs +
    ">" +
    shape.children.map((child) => encode(child, start, end)).join("") +
    "</" +
    shape.tag +
    ">"
  );
}

export function inspectSvg(source: string) {
  if (source.length > SVG_MAX_BYTES || new TextEncoder().encode(source).length > SVG_MAX_BYTES)
    throw new Error("SVG > " + SVG_MAX_BYTES + " bytes");
  const parser = new SaxesParser();
  const reject = (reason: string): never => {
    throw new Error(parser.line + ":" + parser.column + " · " + reason);
  };
  parser.on("doctype", () => reject("DOCTYPE"));
  parser.on("processinginstruction", (pi) => reject(pi.target));
  let count = 0;
  let unsupported = "";
  let skipped = 0;
  const stack: Shape[] = [];
  let root: Shape | undefined;
  const candidates: Shape[] = [];
  parser.on("opentag", ({ name: tag, attributes: attrs }) => {
    if (++count > 2048) reject("elements > 2048");
    if (stack.length + skipped >= 32) reject("depth > 32");
    const parent = stack[stack.length - 1];
    const local = tag.slice(tag.lastIndexOf(":") + 1);
    if (/^(script|style|foreignObject|animate.*|set|discard|iframe|audio|video)$/i.test(local))
      reject(tag);
    for (const [key, value] of Object.entries(attrs)) {
      // A local paint server or filter is unsupported, but requires no external resource.
      if (
        /^(fill|stroke|filter|mask|clip-path)$/.test(key) &&
        /^url\(\s*#[\w.-]+\s*\)$/i.test(value)
      ) {
        unsupported ||= parser.line + ":" + parser.column + " · " + tag + " @" + key;
        delete attrs[key];
        continue;
      }
      if (/(^|:)(on.*|href|src|base|style)$/i.test(key) || /url\s*\(|\\|\/\*|@import/i.test(value))
        reject(tag + " @" + key);
      if (!attributes.has(key)) delete attrs[key];
      if (key === "d" && value.length > 65536) reject("path @d > 65536");
    }
    if (skipped || (parent && !geometry.has(tag) && tag !== "g")) {
      if (!skipped && !["title", "desc", "metadata"].includes(tag))
        unsupported ||= parser.line + ":" + parser.column + " · " + tag;
      skipped++;
      return;
    }
    const index = (parent?.children.filter((s) => s.tag === tag).length ?? 0) + 1;
    const label = attrs.id ? "#" + attrs.id : tag + "[" + index + "]";
    const shape: Shape = {
      tag,
      attrs,
      label,
      depth: stack.length - 1,
      start: count,
      end: count,
      children: [],
    };
    if (!parent) root = shape;
    else {
      parent.children.push(shape);
      // Splitting opacity across layers would blend overlapping siblings twice.
      const composited = stack.some(
        ({ attrs }) => attrs.opacity !== undefined && Number(attrs.opacity) !== 1,
      );
      const hidden = ({ attrs }: Shape) =>
        attrs.display?.trim().toLowerCase() === "none" ||
        /^(hidden|collapse)$/i.test(attrs.visibility?.trim() ?? "") ||
        Number(attrs.opacity) === 0;
      if (!composited && !stack.some(hidden) && !hidden(shape)) candidates.push(shape);
    }
    stack.push(shape);
  });
  parser.on("closetag", () => {
    if (skipped) skipped--;
    else stack.pop()!.end = count;
  });
  parser.write(source).close();
  if (root?.tag !== "svg") throw new Error("Expected <svg>");
  const size = dimensions(root.attrs);
  root.attrs.xmlns = "http://www.w3.org/2000/svg";
  const svg = root;
  function image(start: number, end: number) {
    return SVG_DATA_PREFIX + encodeURIComponent(encode(svg, start, end));
  }
  const preview = image(1, count);
  const layers = unsupported ? [] : candidates.filter((s) => s.tag !== "g" || s.children.length);
  const choices = layers.filter((s) => s.tag === "g" || s.attrs.id);
  const sourceKey = artworkKey(preview);
  function define(indices: readonly number[], name: string): SvgPart {
    return check({
      layers: [...indices],
      name: name.trim(),
      partId: createUuid(),
      version: "1",
      sourceKey,
      pivotX: 50,
      pivotY: 50,
      rpm: 30,
      direction: "clockwise",
      propertyId: "",
      effect: "rotation",
      initial: "stopped",
    });
  }
  function check(input: unknown) {
    if (
      !validSvgPart(input) ||
      input.sourceKey !== sourceKey ||
      input.layers.some((i) => !layers[i])
    )
      throw new Error("SVG part");
    return input;
  }
  function importPart(json: string) {
    if (json.length > 65536) throw new Error("SVG part");
    return check(JSON.parse(json));
  }
  function impeller(definition: SvgPart): NonNullable<MaterialItem["impeller"]> {
    const { partId, version, pivotX, pivotY, rpm, direction, propertyId, name } = check(definition);
    const runs: { start: number; end: number }[] = [];
    for (const shape of definition.layers
      .map((i) => layers[i]!)
      .sort((a, b) => a.start - b.start)) {
      const prev = runs[runs.length - 1];
      if (prev && shape.start <= prev.end + 1) prev.end = Math.max(prev.end, shape.end);
      else runs.push({ start: shape.start, end: shape.end });
    }
    // Limit the number of independently decoded full-viewport textures.
    if (runs.length > 8) throw new Error("SVG > 8");
    const first = runs[0]!;
    const between = runs
      .slice(1)
      .flatMap(({ start, end }, i) => [image(runs[i]!.end + 1, start - 1), image(start, end)]);
    return {
      partId,
      version,
      pivotX,
      pivotY,
      rpm,
      direction,
      radius: 50,
      ...(propertyId ? { feedback: { propertyId } } : {}),
      svg: {
        name,
        definition,
        before: image(1, first.start - 1),
        rotor: image(first.start, first.end),
        ...(between.length ? { between } : {}),
        after: image(runs[runs.length - 1]!.end + 1, count),
      },
    };
  }
  function selected(index: number) {
    const shape = choices[index];
    if (!shape || !Number.isInteger(index)) throw new Error("SVG candidate");
    return shape;
  }
  function isolate(index: number) {
    const shape = selected(index);
    return image(shape.start, shape.end);
  }
  function confirm(name: string, choice?: { index: number; name: string } | SvgPart): MaterialItem {
    if (!name.trim()) throw new Error("SVG name");
    const scale = Math.min(1, 240 / Math.max(size.width, size.height));
    const material: MaterialItem = {
      type: "svg_" + createUuid(),
      name: name.trim(),
      category: "basic_shape",
      ...(unsupported ? { svgStaticOnly: true } : {}),
      thumbnail: preview,
      defaultVisual: {
        width: size.width * scale,
        height: size.height * scale,
        renderType: "svg",
        src: preview,
      },
    };
    if (choice)
      material.impeller = impeller(
        "index" in choice ? define([layers.indexOf(selected(choice.index))], choice.name) : choice,
      );
    return material;
  }
  return {
    unsupported,
    preview,
    size,
    layers: layers.map(({ label, depth, start }) => ({ label, depth, element: start - 1 })),
    define,
    importPart,
    impeller,
    candidates: choices.map(({ label }) => ({ label })),
    isolate,
    confirm,
  };
}

// A host that adopts a material takes over its lifetime, including later removal.
export function createMaterialImports() {
  const local = new Map<string, MaterialItem>();
  let project: MaterialItem[] = [];
  return {
    setProject(items: MaterialItem[]) {
      project = structuredClone(items);
    },
    remember(item: MaterialItem) {
      local.set(item.type, structuredClone(item));
    },
    merge(catalog: readonly MaterialItem[]) {
      for (const { type } of catalog) local.delete(type);
      const pinned = new Set(project.map((m) => m.type));
      return [
        ...project,
        ...[...Array.from(local.values()).reverse(), ...catalog].filter((m) => !pinned.has(m.type)),
      ];
    },
  };
}

type SvgMaterial = Pick<MaterialItem, "impeller" | "svgStaticOnly"> &
  Partial<Pick<MaterialItem, "defaultVisual">>;
export function editableSvg(
  material?: SvgMaterial | import("../commands/types").DeepReadonly<SvgMaterial> | null,
) {
  const src = material?.defaultVisual?.src;
  if (material?.svgStaticOnly || !src?.startsWith(SVG_DATA_PREFIX)) return;
  try {
    const draft = inspectSvg(decodeURIComponent(src.slice(SVG_DATA_PREFIX.length)));
    if (draft.layers.length) return draft;
  } catch {
    return;
  }
}
export function resolveImpeller(
  node?: {
    bitmapLayers?: readonly import("../commands/types").DeepReadonly<
      import("../types/schema").BitmapLayer
    >[];
    svgPart?: import("../commands/types").DeepReadonly<SvgPart> | null;
  } | null,
  material?: SvgMaterial | null,
): MaterialItem["impeller"] {
  if (node?.bitmapLayers && material?.defaultVisual?.renderType === "image")
    return {
      ...(material.impeller?.bitmap ? material.impeller : {}),
      bitmap: true,
      partId: "bitmap-blade",
      version: "1",
      pivotX: material.impeller?.bitmap ? material.impeller.pivotX : 50,
      pivotY: material.impeller?.bitmap ? material.impeller.pivotY : 50,
      radius: 50,
    };
  if (material?.impeller?.bitmap) return;
  const part = node?.svgPart;
  if (part === undefined)
    return material?.impeller?.svg?.definition?.effect === "static"
      ? undefined
      : material?.impeller;
  if (!part || part.effect === "static") return;
  try {
    return editableSvg(material)?.impeller(cloneSvgPart(part));
  } catch {
    return;
  }
}

export function resolvePartMaterial<T extends SvgMaterial>(
  node: Parameters<typeof resolveImpeller>[0],
  material: T | undefined,
  catalog?: BitmapCatalog,
) {
  if (!material) return;
  if (
    catalog &&
    node?.bitmapLayers &&
    !bitmapSources(node.bitmapLayers, material.defaultVisual?.src, (type) =>
      bitmapSource(catalog, type),
    )
  )
    return { ...material, impeller: undefined };
  return { ...material, impeller: resolveImpeller(node, material) };
}

export function svgLayers(svg: NonNullable<NonNullable<MaterialItem["impeller"]>["svg"]>) {
  return [svg.before, svg.rotor, ...(svg.between ?? []), svg.after].map((src, index) => ({
    src,
    rotating: index % 2 === 1,
  }));
}
export function hasMotionPart(
  node: Parameters<typeof resolveImpeller>[0],
  material: (SvgMaterial & Pick<MaterialItem, "valveHandle">) | undefined,
  target: Exclude<RotationRule["target"], { kind: "marker" } | undefined>,
  catalog: BitmapCatalog,
) {
  if (
    target.kind === "impeller" &&
    node?.bitmapLayers &&
    !bitmapSources(node.bitmapLayers, material?.defaultVisual?.src, (type) =>
      bitmapSource(catalog, type),
    )
  )
    return false;
  const part = target.kind === "valve" ? material?.valveHandle : resolveImpeller(node, material);
  return part?.partId === target.partId && part.version === target.version;
}
