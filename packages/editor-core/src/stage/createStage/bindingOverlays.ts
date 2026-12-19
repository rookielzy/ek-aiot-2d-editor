import { designRect } from "./motionLayer";
import Konva from "konva";

import type { NodeRenderRef, StageUiTheme } from "../types";
import type {
  EditBindingOverlaysPayload,
  CreateStageOptions,
  SelectedBindingTarget,
} from "./publicTypes";

export type BindingOverlaysHandle = ReturnType<typeof createBindingOverlays>;

export function createBindingOverlays(params: {
  group: Konva.Group;
  nodeIdToRender: Map<string, NodeRenderRef>;
  hasPorts: (nodeId: string) => boolean;
  getUiTheme: () => StageUiTheme;
  enabled: () => boolean;
  isEditMode: () => boolean;
  getPayload: () => EditBindingOverlaysPayload | null;
  applyTransformer: () => void;
  onChange: CreateStageOptions["onBindingSelectionChange"];
}) {
  let selected: SelectedBindingTarget = null;
  let hoveredNode: string | null = null;
  let hovered: SelectedBindingTarget = null;
  let selectedIds: readonly string[] = [];

  function shape(target: NonNullable<SelectedBindingTarget>) {
    return params.nodeIdToRender
      .get(target.nodeId)
      ?.bindingTextRefs.find((ref) => ref.bindingId === target.bindingId)?.textShape;
  }

  function resolve(hit: Konva.Node | null): SelectedBindingTarget {
    if (!params.enabled() || !(hit instanceof Konva.Text) || !hit.isVisible()) return null;
    const nodeId = hit.getAttr("nodeId"),
      bindingId = hit.getAttr("bindingId");
    if (typeof nodeId !== "string" || typeof bindingId !== "string") return null;
    const target = { nodeId, bindingId };
    return shape(target) === hit ? target : null;
  }

  function frame(
    target: NonNullable<SelectedBindingTarget>,
    kind: "selected" | "hover" | "missing",
  ) {
    const active = kind === "selected";
    const missing = kind === "missing";
    const text = shape(target);
    if (!text?.isVisible()) return;
    const { x, y, width, height } = designRect(text);
    const theme = params.getUiTheme();
    params.group.add(
      new Konva.Rect({
        name: "binding-" + kind,
        x: x - (missing ? 2 : 4),
        y: y - (missing ? 1 : 3),
        width: width + (missing ? 4 : 8),
        height: height + (missing ? 2 : 6),
        cornerRadius: 4,
        stroke: missing ? theme.warning : theme.accent,
        strokeWidth: active ? 1.5 : 1,
        opacity: active ? 1 : 0.6,
        dash: missing ? [] : [4, 3],
        fill: kind === "hover" ? theme.accentSoftFill : undefined,
      }),
    );
    if (kind === "hover")
      params.group.add(
        new Konva.Circle({
          x: x - 4,
          y: y + height / 2,
          radius: 3,
          fill: theme.accent,
          opacity: 0.7,
        }),
      );
  }

  function same(a: SelectedBindingTarget, b: SelectedBindingTarget) {
    return a?.nodeId === b?.nodeId && a?.bindingId === b?.bindingId;
  }
  function badge(nodeId: string, label: string) {
    const render = params.nodeIdToRender.get(nodeId);
    if (!render?.group.isVisible()) return;
    const theme = params.getUiTheme();
    const bounds = designRect(render.primaryShape);
    const text = new Konva.Text({
      name: "binding-device",
      text: label,
      fontSize: 12,
      fill: theme.overlayText,
      wrap: "none",
      ellipsis: true,
    });
    if (text.width() > 160) text.width(160);
    const width = text.width() + 18;
    const x = bounds.x;
    // Reserve the 18px port direction line plus its handle and label padding.
    let y = bounds.y - (params.hasPorts(nodeId) ? 56 : 34);
    for (const { textShape } of render.bindingTextRefs) {
      if (!textShape.visible()) continue;
      const rect = designRect(textShape);
      if (rect.x < x + width && rect.x + rect.width > x) y = Math.min(y, rect.y - 30);
    }
    text.position({ x: x + 9, y: y + 5 });
    params.group.add(
      new Konva.Rect({
        x,
        y,
        width,
        height: 22,
        cornerRadius: 11,
        fill: theme.overlaySurface,
        stroke: theme.borderMuted,
        strokeWidth: 1,
      }),
      text,
    );
  }
  function refresh() {
    params.group.destroyChildren();
    if (!params.isEditMode()) return;
    const payload = params.getPayload();
    const labels = payload?.nodeDeviceLabels;
    if (labels) {
      const ids = new Set(selectedIds);
      if (hoveredNode) ids.add(hoveredNode);
      for (const id of ids) {
        if (Object.prototype.hasOwnProperty.call(labels, id) && labels[id]) badge(id, labels[id]);
      }
    }
    for (const [nodeId, ids] of Object.entries(payload?.missingBindingIdsByNode ?? {})) {
      for (const bindingId of ids) frame({ nodeId, bindingId }, "missing");
    }
    if (!params.enabled()) return;
    if (hovered && !same(hovered, selected)) frame(hovered, "hover");
    if (selected) frame(selected, "selected");
  }
  function hover(target: SelectedBindingTarget, nodeId: string | null = target?.nodeId ?? null) {
    if (same(hovered, target) && nodeId === hoveredNode) return;
    hoveredNode = nodeId;
    hovered = target;
    refresh();
  }
  function select(target: SelectedBindingTarget, notify = true) {
    if (
      target &&
      (!params.enabled() ||
        selectedIds.length !== 1 ||
        selectedIds[0] !== target.nodeId ||
        !shape(target))
    )
      target = null;
    if (same(selected, target)) return;
    selected = target;
    params.applyTransformer();
    refresh();
    if (notify) params.onChange?.(target);
  }
  function setSelection(ids: readonly string[]) {
    selectedIds = ids;
    select(selected);
    refresh();
  }
  function reset() {
    hoveredNode = null;
    hovered = null;
    select(null);
    refresh();
  }
  return {
    resolve,
    hover,
    select,
    setSelection,
    refresh,
    reset,
    getSelected: () => selected,
    isHovered: () => !!hovered,
  };
}
