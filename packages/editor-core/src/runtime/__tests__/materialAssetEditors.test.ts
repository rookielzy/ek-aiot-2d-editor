import { describe, expect, it, vi } from "vitest";

import {
  BITMAP_COMPATIBILITY_HINT,
  BITMAP_LAYER_ROLES,
  MAX_FPS,
  MAX_FRAMES,
  MIN_FPS,
  SVG_MAX_BYTES,
  assessMaterialAdoptNodes,
  buildFrameAssetFromDraft,
  buildMaterialVersionOverview,
  buildSvgImportPlacement,
  canAddFrameType,
  canConfirmSvgImport,
  canEditBitmapNode,
  canEditMaterialVersions,
  compareVersionStrings,
  computeDefaultEndFrame,
  computeFrameGridCount,
  createAddNodeFromMaterialCommand,
  createBatchAdoptMaterialCommand,
  createBitmapLayersDraft,
  createFrameAssetDraft,
  createHeadlessEditor,
  createInitialSvgPartDraft,
  createSetRotationRuleCommand,
  decodeSvgPreviewMarkup,
  defaultSvgPartName,
  describeSvgPartStacks,
  editableSvg,
  getMaterialAssetTabs,
  inspectSvg,
  inspectSvgPartRepairStatus,
  isBitmapLayerOptionDisabled,
  listBitmapMaterialOptions,
  moveBitmapLayer,
  parseSvgPartJsonImport,
  prepareMaterialReleasePreview,
  resolveSvgImportNoteKind,
  snapSvgPivotPercent,
  stripSvgFileExtension,
  toggleSvgPartLayer,
  validateBitmapLayersDraft,
  validateFrameAssetDraft,
  validateSvgFileSize,
  validateSvgPartDraft,
  type MaterialItem,
} from "../../index";
import { fanImages } from "../../__tests__/bitmapFixture";

const groupedSvgSource =
  '<svg viewBox="0 0 120 80"><rect width="120" height="80"/><g id="wheel"><path d="M20 20H40V40Z"/></g><circle cx="60" cy="40" r="8"/></svg>';
const flatSvgSource =
  '<svg viewBox="0 0 100 60"><rect width="100" height="60"/><path d="M50 30H70V40Z"/><path d="M50 30H30V20Z"/></svg>';
const unsupportedSvgSource =
  '<svg viewBox="0 0 60 60"><defs><linearGradient id="g"/></defs><rect width="60" height="60" fill="url(#g)"/></svg>';

describe("svgImportForm pure helpers", () => {
  it("validates SVG file size, strips extension, and resolves note kinds", () => {
    expect(validateSvgFileSize(1024, "pump.svg")).toBeNull();
    expect(validateSvgFileSize(SVG_MAX_BYTES + 1, "huge.svg")).toEqual({
      code: "file_too_large",
      detail: `huge.svg > ${SVG_MAX_BYTES} bytes`,
    });
    expect(stripSvgFileExtension("MyFan.SVG")).toBe("MyFan");
    expect(stripSvgFileExtension("no-ext")).toBe("no-ext");

    const grouped = inspectSvg(groupedSvgSource);
    expect(resolveSvgImportNoteKind(grouped)).toBe("candidates");
    expect(defaultSvgPartName(grouped, 0)).toBe("wheel");
    expect(canConfirmSvgImport("Fan", null, "")).toBe(true);
    expect(canConfirmSvgImport("   ", null, "")).toBe(false);
    expect(canConfirmSvgImport("Fan", 0, "  ")).toBe(false);
    expect(canConfirmSvgImport("Fan", 0, "Rotor")).toBe(true);

    const flat = inspectSvg(flatSvgSource);
    expect(resolveSvgImportNoteKind(flat)).toBe("group_on_canvas");

    const fallback = inspectSvg(unsupportedSvgSource);
    expect(resolveSvgImportNoteKind(fallback)).toBe("unsupported_fallback");

    const material = grouped.confirm("Grouped Fan", { index: 0, name: "Rotor" });
    expect(buildSvgImportPlacement(material)).toEqual({
      materialType: material.type,
      dropWorld: {
        x: 24 + material.defaultVisual.width / 2,
        y: 24 + material.defaultVisual.height / 2,
      },
    });
  });
});

describe("svgPartEditor pure helpers", () => {
  it("initializes, validates, snaps pivot, describes occlusion stacks, and repairs missing SVG parts", () => {
    const imported = inspectSvg(flatSvgSource).confirm("Flat Pump");
    const editable = editableSvg(imported);
    expect(editable).toBeDefined();
    if (!editable) throw new Error("Expected editable SVG");

    expect(decodeSvgPreviewMarkup(editable.preview)).toContain("<svg");

    const editor = createHeadlessEditor();
    editor.execute(
      createAddNodeFromMaterialCommand({ material: imported, dropWorld: { x: 100, y: 100 } }),
    );
    const node = editor.exportDocument().nodes[0]!;

    const initialStatus = inspectSvgPartRepairStatus(node, imported);
    expect(initialStatus).toMatchObject({
      repairNeeded: false,
      hasExistingRotation: false,
      hasCurrentPart: false,
      canRestoreCatalog: false,
    });

    const draft = createInitialSvgPartDraft(editable, node, imported, "叶轮");
    expect(draft.layers).toEqual([]);
    expect(draft.name).toBe("叶轮");
    expect(validateSvgPartDraft(editable, draft)).toEqual({ ok: false, code: "invalid_part" });

    const withLayers = { ...draft, layers: toggleSvgPartLayer(toggleSvgPartLayer([], 1), 2) };
    expect(withLayers.layers).toEqual([1, 2]);
    const valid = validateSvgPartDraft(editable, withLayers);
    expect(valid.ok).toBe(true);
    if (!valid.ok) throw new Error("Expected valid SVG part");
    expect(valid.stacks.map((s) => ({ role: s.role, rotating: s.rotating }))).toEqual([
      { role: "before", rotating: false },
      { role: "rotor", rotating: true },
      { role: "after", rotating: false },
    ]);
    expect(describeSvgPartStacks(valid.impeller.svg!).length).toBe(3);

    // Pivot snapping snaps near 0, 50, 100% and rounds otherwise
    expect(snapSvgPivotPercent(101, 200)).toBe(50);
    expect(snapSvgPivotPercent(1, 200)).toBe(0);
    expect(snapSvgPivotPercent(199, 200)).toBe(100);
    expect(snapSvgPivotPercent(55, 200)).toBe(27.5);

    // Repair status preserves target partId and version on JSON import
    editor.execute(
      createSetRotationRuleCommand(node.id, {
        target: { kind: "impeller", partId: "orig-part", version: "1" },
        enabled: false,
        feedback: { propertyId: "run" },
        pivotX: 50,
        pivotY: 50,
        rpm: 30,
        direction: "clockwise",
      }),
    );
    const brokenNode = editor.exportDocument().nodes[0]!;
    const repairStatus = inspectSvgPartRepairStatus(brokenNode, imported);
    expect(repairStatus.repairNeeded).toBe(true);
    expect(repairStatus.targetPartId).toBe("orig-part");
    expect(repairStatus.targetVersion).toBe("1");

    const exportedJson = JSON.stringify({ ...valid.part, partId: "other-id", version: "9" });
    const importedResult = parseSvgPartJsonImport(editable, exportedJson, repairStatus);
    expect(importedResult.ok).toBe(true);
    if (!importedResult.ok) throw new Error("Expected JSON import to succeed");
    expect(importedResult.draft.partId).toBe("orig-part");
    expect(importedResult.draft.version).toBe("1");

    expect(parseSvgPartJsonImport(editable, "{invalid")).toEqual({
      ok: false,
      code: "invalid_json",
    });
  });

  it("reports max_stacks when more than 8 separated rotating stacks are selected", () => {
    const paths = Array.from(
      { length: 18 },
      (_, idx) => `<path d="M${idx} 0H${idx + 1}V2Z"/>`,
    ).join("");
    const manySvg = inspectSvg(`<svg viewBox="0 0 40 20">${paths}</svg>`).confirm("Many");
    const editable = editableSvg(manySvg)!;
    const editor = createHeadlessEditor();
    editor.execute(
      createAddNodeFromMaterialCommand({ material: manySvg, dropWorld: { x: 0, y: 0 } }),
    );
    const node = editor.exportDocument().nodes[0]!;
    const draft = createInitialSvgPartDraft(editable, node, manySvg, "Blades");
    const alternating = [0, 2, 4, 6, 8, 10, 12, 14, 16];
    expect(validateSvgPartDraft(editable, { ...draft, layers: alternating })).toEqual({
      ok: false,
      code: "max_stacks",
    });
  });
});

describe("bitmapEditor and frameEditor pure helpers", () => {
  it("validates bitmap layers, reordering, distinct blade enforcement, and compatibility hint", () => {
    expect(BITMAP_LAYER_ROLES).toEqual(["base", "blade", "cover"]);
    expect(BITMAP_COMPATIBILITY_HINT["zh-CN"]).toContain("GIF / 动态 WebP 仅显示静态封面");
    expect(BITMAP_COMPATIBILITY_HINT["en-US"]).toContain("GIF and animated WebP");

    const editor = createHeadlessEditor();
    editor.execute(
      createAddNodeFromMaterialCommand({ material: fanImages[0]!, dropWorld: { x: 0, y: 0 } }),
    );
    const node = editor.exportDocument().nodes[0]!;

    expect(canEditBitmapNode(node, fanImages)).toBe(true);
    expect(getMaterialAssetTabs(node, fanImages)).toEqual(["bitmap-frame", "version"]);

    const options = listBitmapMaterialOptions(fanImages);
    expect(options).toHaveLength(4);
    expect(isBitmapLayerOptionDisabled("blade", fanImages[0]!, fanImages[0])).toBe(true);
    expect(isBitmapLayerOptionDisabled("base", fanImages[0]!, fanImages[0])).toBe(false);

    const draft = createBitmapLayersDraft(node);
    expect(draft.map((layer) => layer.role)).toEqual(["base", "blade", "cover"]);
    expect(validateBitmapLayersDraft(draft, fanImages[0], options)).toBe(false);

    draft[0]!.type = "back";
    draft[1]!.type = "wheel";
    draft[2]!.type = "front";
    expect(validateBitmapLayersDraft(draft, fanImages[0], options)).toBe(true);

    const reordered = moveBitmapLayer(draft, 2, -1);
    expect(reordered.map((layer) => layer.role)).toEqual(["base", "cover", "blade"]);
    expect(moveBitmapLayer(draft, 0, -1)).toEqual(draft);
  });

  it("creates, edits, and validates frame sequences and sprite sheets", () => {
    const options = listBitmapMaterialOptions(fanImages);
    const initial = createFrameAssetDraft(undefined);
    expect(initial).toMatchObject({
      types: [],
      columns: 1,
      rows: 1,
      fps: 12,
      start: 1,
      end: 1,
      cycles: 0,
      stop: 0,
      direction: "forward",
    });
    expect(validateFrameAssetDraft(initial, options)).toEqual({
      ok: false,
      reason: "invalid_asset",
    });
    expect(canAddFrameType(initial, "front")).toBe(true);
    expect(computeFrameGridCount(2, 3)).toBe(6);
    expect(computeDefaultEndFrame(0, 2, 3)).toBe(6);

    const sequenceDraft = {
      ...initial,
      types: ["front", "back"],
      end: 2,
      fps: 8,
    };
    const validSeq = validateFrameAssetDraft(sequenceDraft, options);
    expect(validSeq).toEqual({
      ok: true,
      asset: {
        types: ["front", "back"],
        fps: 8,
        start: 0,
        end: 1,
        cycles: 0,
        stop: "hold",
        direction: "forward",
      },
    });

    const spriteDraft = {
      ...initial,
      types: ["front"],
      columns: 2,
      rows: 2,
      end: 4,
      stop: 2,
      cycles: 3,
      direction: "alternate" as const,
    };
    expect(canAddFrameType(spriteDraft, "back")).toBe(false);
    expect(buildFrameAssetFromDraft(spriteDraft)).toEqual({
      types: ["front"],
      grid: { columns: 2, rows: 2 },
      fps: 12,
      start: 0,
      end: 3,
      cycles: 3,
      stop: 1,
      direction: "alternate",
    });
    expect(validateFrameAssetDraft(spriteDraft, options).ok).toBe(true);

    // Missing catalog material is flagged
    expect(
      validateFrameAssetDraft({ ...sequenceDraft, types: ["front", "deleted_img"] }, options),
    ).toEqual({
      ok: false,
      reason: "missing_material",
    });

    // Respects bounds constants
    expect(MIN_FPS).toBeGreaterThan(0);
    expect(MAX_FPS).toBeGreaterThan(MIN_FPS);
    expect(MAX_FRAMES).toBeGreaterThan(1);
  });
});

describe("versionEditor pure helpers and batch adopt command", () => {
  const fanV1: MaterialItem = {
    ...fanImages[0]!,
    impeller: { partId: "wheel", version: "1", pivotX: 50, pivotY: 50, radius: 30 },
  };
  const fanV2Compatible: MaterialItem = {
    ...fanV1,
    name: "Fan v2",
    type: "@release/fan/2",
    impeller: { partId: "wheel", version: "2", pivotX: 48, pivotY: 52, radius: 30 },
  };
  const fanV10Replaced: MaterialItem = {
    ...fanV1,
    name: "Fan v10",
    type: "@release/fan/10",
    impeller: { partId: "new-rotor", version: "10", pivotX: 50, pivotY: 50, radius: 30 },
  };

  function setupTwoFans() {
    const editor = createHeadlessEditor();
    editor.execute(
      createAddNodeFromMaterialCommand({ material: fanV1, dropWorld: { x: 0, y: 0 } }),
    );
    editor.execute(
      createAddNodeFromMaterialCommand({ material: fanV1, dropWorld: { x: 120, y: 0 } }),
    );
    const nodes = editor.exportDocument().nodes;
    editor.execute(
      createSetRotationRuleCommand(nodes[0]!.id, {
        target: { kind: "impeller", partId: "wheel", version: "1" },
        enabled: false,
        feedback: {},
        pivotX: 37,
        pivotY: 50,
        rpm: 30,
        direction: "clockwise",
      }),
    );
    editor.execute(
      createSetRotationRuleCommand(nodes[1]!.id, {
        target: { kind: "impeller", partId: "wheel", version: "1" },
        enabled: false,
        feedback: {},
        pivotX: 50,
        pivotY: 50,
        rpm: 30,
        direction: "clockwise",
      }),
    );
    return editor;
  }

  it("compares natural version strings and projects latest version overview", () => {
    expect(compareVersionStrings("", "1")).toBeLessThan(0);
    expect(compareVersionStrings("2", "10")).toBeLessThan(0);
    expect(compareVersionStrings("1.2", "1.10")).toBeLessThan(0);

    const editor = setupTwoFans();
    const doc = editor.exportDocument();
    const catalog = [fanV1, fanV2Compatible, fanV10Replaced];
    expect(canEditMaterialVersions(doc.nodes[0]!, catalog)).toBe(true);

    const overview = buildMaterialVersionOverview(doc.nodes[0]!, doc.nodes, catalog);
    expect(overview.family).toBe("fan");
    expect(overview.currentVersion).toBe("");
    expect(overview.latestOption?.type).toBe("@release/fan/10");
    expect(overview.isUpToDate).toBe(false);
    expect(overview.familyNodeIds).toEqual(doc.nodes.map((n) => n.id));
    expect(overview.switchableOptions.map((o) => o.type)).toEqual([
      "@release/fan/10",
      "@release/fan/2",
    ]);
    expect(overview.batchTargetOptions.map((o) => o.type)).toEqual([
      "@release/fan/10",
      "@release/fan/2",
    ]);

    // When selected node is already latest while a sibling is older, batchTargetOptions still includes latest
    const mixedNodes = [{ ...doc.nodes[0]!, type: "@release/fan/10" }, doc.nodes[1]!];
    const latestOverview = buildMaterialVersionOverview(mixedNodes[0]!, mixedNodes, catalog);
    expect(latestOverview.isUpToDate).toBe(true);
    expect(latestOverview.batchTargetOptions.map((o) => o.type)).toContain("@release/fan/10");

    // Removing targetType from catalog returns empty assessment safely instead of throwing
    expect(
      assessMaterialAdoptNodes(doc.nodes, [doc.nodes[0]!.id], [fanV1], "@release/fan/999", false),
    ).toEqual([]);
  });

  it("executes atomic batch material upgrades with explicit relink confirmation and single-step undo", () => {
    const editor = setupTwoFans();
    const before = editor.exportDocument();
    const catalog = [fanV1, fanV2Compatible, fanV10Replaced];
    const ids = before.nodes.map((n) => n.id);

    const assessments = assessMaterialAdoptNodes(
      before.nodes,
      ids,
      catalog,
      fanV10Replaced.type,
      false,
    );
    expect(assessments).toHaveLength(2);
    expect(assessments[0]).toMatchObject({
      nodeId: ids[0],
      repair: "new-rotor",
      blocked: false,
      overrides: ["pivot"],
    });
    expect(assessments[1]).toMatchObject({
      nodeId: ids[1],
      repair: "new-rotor",
      blocked: false,
      overrides: [],
    });

    // Rejects silent relink when repair is omitted
    expect(() =>
      createBatchAdoptMaterialCommand(
        before.nodes,
        ids.map((nodeId) => ({ nodeId })),
        catalog,
        fanV10Replaced.type,
        false,
      ),
    ).toThrow();

    // Explicit relink succeeds atomically across both instances
    const batchCmd = createBatchAdoptMaterialCommand(
      before.nodes,
      ids.map((nodeId) => ({ nodeId, repair: "new-rotor" })),
      catalog,
      fanV10Replaced.type,
      false,
    );
    expect(editor.execute(batchCmd).status).toBe("changed");
    const after = editor.exportDocument();
    expect(after.nodes[0]?.type).toBe(fanV10Replaced.type);
    expect(after.nodes[0]?.motion?.rotation?.pivotX).toBe(37);
    expect(after.nodes[0]?.motion?.rotation?.target).toEqual({
      kind: "impeller",
      partId: "new-rotor",
      version: "10",
    });
    expect(after.nodes[1]?.type).toBe(fanV10Replaced.type);
    expect(after.nodes[1]?.motion?.rotation?.target).toEqual({
      kind: "impeller",
      partId: "new-rotor",
      version: "10",
    });

    // Single undo restores both instances identically
    editor.undo();
    expect(editor.exportDocument()).toEqual(before);
  });

  it("validates release/fork preview and rechecks publish permission at confirm time", () => {
    const editor = setupTwoFans();
    const doc = editor.exportDocument();
    let allowed = true;
    const save = vi.fn();
    const host = { canPublish: () => allowed, save };

    // Fork requires a different family ID
    expect(
      prepareMaterialReleasePreview(doc.nodes, doc.nodes[0]!, [fanV1], host, {
        family: "fan",
        version: "2",
        name: "Forked Fan",
        fork: true,
      }),
    ).toEqual({ ok: false, code: "invalid_release" });

    // Publish preview for same family succeeds
    const preview = prepareMaterialReleasePreview(doc.nodes, doc.nodes[0]!, [fanV1], host, {
      family: "fan",
      version: "2",
      name: "Fan II",
      fork: false,
    });
    expect(preview.ok).toBe(true);
    if (!preview.ok) throw new Error("Expected preview to succeed");
    expect(preview.plan.affected).toHaveLength(2);

    // Permission revoked before final confirm blocks publish
    allowed = false;
    expect(preview.plan.publish(host)).toBe(false);
    expect(save).not.toHaveBeenCalled();

    allowed = true;
    expect(preview.plan.publish(host)).toBe(true);
    expect(save).toHaveBeenCalledTimes(1);
  });
});
