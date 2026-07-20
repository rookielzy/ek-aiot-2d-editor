import Konva from "konva";

import type { PipePoint } from "../../types/schema";
import {
  EditorMode,
  EditorTool,
  type EditorMode as EditorModeValue,
  type EditorTool as EditorToolValue,
} from "../../types/interaction";

import type { SnapGuidesHandle } from "./snapGuides";
import type { PipeSnapHandle } from "./pipeSnap";
import type { SnapReferenceRect, SnapResult } from "../snapping";

type PipeDraftConstraint = "orthogonal" | "free";

const EMPTY_SNAP: SnapResult = { dx: 0, dy: 0, matchX: null, matchY: null };

export interface PipeDraftHandle {
  hasPoints: () => boolean;
  getPointsWorld: () => PipePoint[];
  markReferenceDirty: () => void;
  clear: () => void;
  onPointerDownWorld: (params: { point: PipePoint; shiftKey: boolean }) => void;
  onPointerMoveWorld: (params: { point: PipePoint; shiftKey: boolean }) => void;
  syncPreviewFromLatestPointer: (params: { shiftKey: boolean }) => void;
  finish: () => void;
  cancel: () => void;
}

export function createPipeDraft(params: {
  pipeDraftLine: Konva.Line;
  snapGuides: SnapGuidesHandle;
  pipeSnap: PipeSnapHandle;
  getMode: () => EditorModeValue;
  getTool: () => EditorToolValue;
  getSnappingEnabled: () => boolean;
  buildPipeAnchorReferenceRects: () => SnapReferenceRect[];
  requestWorldDraw: () => void;
  requestToolChange: (tool: EditorToolValue) => boolean;
  onCommit: (pointsWorld: PipePoint[]) => void;
}): PipeDraftHandle {
  let pointsWorld: PipePoint[] = [];
  let pointerWorldLatest: PipePoint | null = null;
  let referenceRects: SnapReferenceRect[] = [];
  let referenceDirty = true;

  function ensureReferenceRects(): SnapReferenceRect[] {
    if (!referenceDirty) return referenceRects;
    referenceRects = params.buildPipeAnchorReferenceRects();
    referenceDirty = false;
    return referenceRects;
  }

  function projectOrthogonal(last: PipePoint, raw: PipePoint): PipePoint {
    const dx = raw.x - last.x;
    const dy = raw.y - last.y;
    return Math.abs(dx) >= Math.abs(dy) ? { x: raw.x, y: last.y } : { x: last.x, y: raw.y };
  }

  function resolveNextPoint(input: {
    last: PipePoint;
    raw: PipePoint;
    constraint: PipeDraftConstraint;
    referenceRects: SnapReferenceRect[];
  }): { point: PipePoint; snap: SnapResult } | null {
    const base =
      input.constraint === "orthogonal"
        ? projectOrthogonal(input.last, input.raw)
        : { x: input.raw.x, y: input.raw.y };

    if (base.x === input.last.x && base.y === input.last.y) return null;

    const resolved = params.pipeSnap.resolvePointSnap({
      point: base,
      referenceRects: input.referenceRects,
    });
    if (input.constraint === "free") return { point: resolved.point, snap: resolved.snap };

    const horizontal = base.y === input.last.y;
    const axisSnap = params.pipeSnap.toAxisSnap({
      snap: resolved.snap,
      axis: horizontal ? "x" : "y",
    });
    const point: PipePoint = horizontal
      ? { x: base.x + axisSnap.dx, y: base.y }
      : { x: base.x, y: base.y + axisSnap.dy };

    if (point.x === input.last.x && point.y === input.last.y) return null;
    return { point, snap: axisSnap };
  }

  function render(previewPoint: PipePoint | null): void {
    if (pointsWorld.length === 0) {
      if (!params.pipeDraftLine.visible() && params.pipeDraftLine.points().length === 0) return;
      params.pipeDraftLine.points([]);
      params.pipeDraftLine.visible(false);
      params.requestWorldDraw();
      return;
    }

    const points: PipePoint[] = previewPoint ? [...pointsWorld, previewPoint] : pointsWorld;

    if (points.length < 2) {
      params.pipeDraftLine.points([]);
      params.pipeDraftLine.visible(false);
      params.requestWorldDraw();
      return;
    }

    const flat: number[] = [];
    for (const point of points) flat.push(point.x, point.y);
    params.pipeDraftLine.points(flat);
    params.pipeDraftLine.visible(true);
    params.requestWorldDraw();
  }

  function getPointsWorld(): PipePoint[] {
    return pointsWorld.map((point) => ({ ...point }));
  }

  function hasPoints(): boolean {
    return pointsWorld.length > 0;
  }

  function markReferenceDirty(): void {
    referenceDirty = true;
  }

  function clear(): void {
    pointsWorld = [];
    pointerWorldLatest = null;
    referenceRects = [];
    referenceDirty = true;
    params.pipeDraftLine.points([]);
    params.pipeDraftLine.visible(false);
    params.snapGuides.hide();
    params.requestWorldDraw();
  }

  function onPointerDownWorld(input: { point: PipePoint; shiftKey: boolean }): void {
    if (params.getMode() !== EditorMode.EDIT) return;
    if (params.getTool() !== EditorTool.DRAW_PIPE) return;

    pointerWorldLatest = input.point;
    const constraint: PipeDraftConstraint = input.shiftKey ? "free" : "orthogonal";
    const refs = params.getSnappingEnabled() ? ensureReferenceRects() : [];

    if (pointsWorld.length === 0) {
      const resolved = params.pipeSnap.resolvePointSnap({
        point: input.point,
        referenceRects: refs,
      });
      pointsWorld.push({ ...resolved.point });
      params.snapGuides.sync(resolved.snap);
      render(null);
      return;
    }

    const last = pointsWorld.length > 0 ? pointsWorld[pointsWorld.length - 1] : undefined;
    if (!last) return;

    const next = resolveNextPoint({ last, raw: input.point, constraint, referenceRects: refs });
    if (!next) {
      params.snapGuides.hide();
      return;
    }

    pointsWorld.push({ ...next.point });
    params.snapGuides.sync(next.snap);
    render(null);
  }

  function onPointerMoveWorld(input: { point: PipePoint; shiftKey: boolean }): void {
    if (params.getMode() !== EditorMode.EDIT) return;
    if (params.getTool() !== EditorTool.DRAW_PIPE) return;
    if (pointsWorld.length === 0) return;

    pointerWorldLatest = input.point;

    const last = pointsWorld.length > 0 ? pointsWorld[pointsWorld.length - 1] : undefined;
    if (!last) return;

    const constraint: PipeDraftConstraint = input.shiftKey ? "free" : "orthogonal";
    const refs = params.getSnappingEnabled() ? ensureReferenceRects() : [];
    const next = resolveNextPoint({ last, raw: input.point, constraint, referenceRects: refs });

    if (!next) {
      params.snapGuides.sync(EMPTY_SNAP);
      render(null);
      return;
    }

    params.snapGuides.sync(next.snap);
    render(next.point);
  }

  function syncPreviewFromLatestPointer(input: { shiftKey: boolean }): void {
    if (params.getTool() !== EditorTool.DRAW_PIPE) return;
    if (pointsWorld.length === 0) return;

    const raw = pointerWorldLatest;
    if (!raw) return;

    const last = pointsWorld[pointsWorld.length - 1];
    if (!last) return;

    const refs = params.getSnappingEnabled() ? ensureReferenceRects() : [];
    const constraint: PipeDraftConstraint = input.shiftKey ? "free" : "orthogonal";
    const next = resolveNextPoint({ last, raw, constraint, referenceRects: refs });

    if (!next) {
      params.snapGuides.sync(EMPTY_SNAP);
      render(null);
      return;
    }

    params.snapGuides.sync(next.snap);
    render(next.point);
  }

  function finish(): void {
    if (params.getMode() !== EditorMode.EDIT) return;
    if (params.getTool() !== EditorTool.DRAW_PIPE) return;

    const committed = getPointsWorld();
    const valid =
      committed.length >= 2 &&
      committed.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y));
    clear();
    const toolChangeAccepted = params.requestToolChange(EditorTool.SELECT);

    if (valid && toolChangeAccepted) {
      params.onCommit(committed);
    }
  }

  function cancel(): void {
    if (params.getMode() !== EditorMode.EDIT) return;
    if (params.getTool() !== EditorTool.DRAW_PIPE) return;

    clear();
    params.requestToolChange(EditorTool.SELECT);
  }

  return {
    hasPoints,
    getPointsWorld,
    markReferenceDirty,
    clear,
    onPointerDownWorld,
    onPointerMoveWorld,
    syncPreviewFromLatestPointer,
    finish,
    cancel,
  };
}
