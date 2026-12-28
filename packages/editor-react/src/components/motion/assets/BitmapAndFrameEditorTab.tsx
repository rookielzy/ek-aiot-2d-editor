import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Film,
  Info,
  Layers,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import {
  EMPTY_SELECT_VALUE,
  MAX_FPS,
  MAX_FRAMES,
  MIN_FPS,
  canAddFrameType,
  computeDefaultEndFrame,
  createBitmapLayersDraft,
  createFrameAssetDraft,
  decodeSelectValue,
  encodeSelectValue,
  isBitmapLayerOptionDisabled,
  listBitmapMaterialOptions,
  moveBitmapLayer,
  validateBitmapLayersDraft,
  validateFrameAssetDraft,
  type BitmapLayer,
  type DeepReadonly,
  type FrameAsset,
  type FrameAssetDraft,
  type MaterialItem,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";

import type { ReactEditorMessages } from "../../../i18n/messages";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { Label } from "../../ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ui/select";
import { Separator } from "../../ui/separator";
import { Slider } from "../../ui/slider";
import { Switch } from "../../ui/switch";

export interface BitmapAndFrameEditorTabProps {
  node: DeepReadonly<NodeInstance>;
  materials: readonly DeepReadonly<MaterialItem>[];
  editable: boolean;
  messages: ReactEditorMessages;
  onSaveLayers: (layers: BitmapLayer[] | null) => void;
  onSaveFrames: (asset: FrameAsset | null) => void;
}

export function BitmapAndFrameEditorTab({
  node,
  materials,
  editable,
  messages,
  onSaveLayers,
  onSaveFrames,
}: BitmapAndFrameEditorTabProps) {
  const ma = messages.motionAssets;
  const idPrefix = useId();

  const sourceMaterial = useMemo(
    () => materials.find((item) => item.type === node.type),
    [materials, node.type],
  );
  const bitmapOptions = useMemo(() => listBitmapMaterialOptions(materials), [materials]);

  const [layersDraft, setLayersDraft] = useState<BitmapLayer[]>(() =>
    createBitmapLayersDraft(node),
  );
  const [bitmapSavedNotice, setBitmapSavedNotice] = useState(false);
  const pendingLayersSaveAckRef = useRef(false);
  const prevLayersNodeIdRef = useRef(node.id);

  const [frameDraft, setFrameDraft] = useState<FrameAssetDraft>(() =>
    createFrameAssetDraft(node.frameAsset),
  );
  const [selectedFrameSource, setSelectedFrameSource] = useState<string>(() =>
    bitmapOptions[0] ? encodeSelectValue(bitmapOptions[0].type) : EMPTY_SELECT_VALUE,
  );
  const [frameSavedNotice, setFrameSavedNotice] = useState(false);
  const pendingFrameSaveAckRef = useRef(false);
  const prevFrameNodeIdRef = useRef(node.id);

  useEffect(() => {
    setLayersDraft(createBitmapLayersDraft(node));
    const sameNode = prevLayersNodeIdRef.current === node.id;
    prevLayersNodeIdRef.current = node.id;
    if (sameNode && pendingLayersSaveAckRef.current) {
      pendingLayersSaveAckRef.current = false;
      return;
    }
    pendingLayersSaveAckRef.current = false;
    setBitmapSavedNotice(false);
  }, [node.id, node.bitmapLayers]);

  useEffect(() => {
    setFrameDraft(createFrameAssetDraft(node.frameAsset));
    const sameNode = prevFrameNodeIdRef.current === node.id;
    prevFrameNodeIdRef.current = node.id;
    if (sameNode && pendingFrameSaveAckRef.current) {
      pendingFrameSaveAckRef.current = false;
      return;
    }
    pendingFrameSaveAckRef.current = false;
    setFrameSavedNotice(false);
  }, [node.id, node.frameAsset]);

  useEffect(() => {
    const current = decodeSelectValue(selectedFrameSource);
    if (!current || !bitmapOptions.some((item) => item.type === current)) {
      setSelectedFrameSource(
        bitmapOptions[0] ? encodeSelectValue(bitmapOptions[0].type) : EMPTY_SELECT_VALUE,
      );
    }
  }, [bitmapOptions, selectedFrameSource]);

  const bitmapValid = useMemo(
    () => validateBitmapLayersDraft(layersDraft, sourceMaterial, bitmapOptions),
    [layersDraft, sourceMaterial, bitmapOptions],
  );

  const frameValidation = useMemo(
    () => validateFrameAssetDraft(frameDraft, bitmapOptions),
    [frameDraft, bitmapOptions],
  );

  const canAddFrame = useMemo(() => {
    if (!editable) return false;
    return canAddFrameType(frameDraft, decodeSelectValue(selectedFrameSource));
  }, [editable, frameDraft, selectedFrameSource]);

  function roleLabel(role: BitmapLayer["role"]): string {
    switch (role) {
      case "base":
        return ma.bitmapRoleBase;
      case "blade":
        return ma.bitmapRoleBlade;
      case "cover":
        return ma.bitmapRoleCover;
    }
  }

  function updateLayerType(index: number, value: string): void {
    const decoded = decodeSelectValue(value);
    setLayersDraft((prev) =>
      prev.map((layer, idx) => (idx === index ? { ...layer, type: decoded } : layer)),
    );
    setBitmapSavedNotice(false);
  }

  function updateLayerVisible(index: number, visible: boolean): void {
    setLayersDraft((prev) =>
      prev.map((layer, idx) => (idx === index ? { ...layer, visible } : layer)),
    );
    setBitmapSavedNotice(false);
  }

  function updateLayerOpacity(index: number, values: number[]): void {
    const pct = values[0];
    if (typeof pct !== "number" || !Number.isFinite(pct)) return;
    const opacity = Number((Math.min(100, Math.max(0, pct)) / 100).toFixed(2));
    setLayersDraft((prev) =>
      prev.map((layer, idx) => (idx === index ? { ...layer, opacity } : layer)),
    );
    setBitmapSavedNotice(false);
  }

  function handleMoveLayer(index: number, delta: -1 | 1): void {
    setLayersDraft((prev) => moveBitmapLayer(prev, index, delta));
    setBitmapSavedNotice(false);
  }

  function handleApplyLayers(): void {
    if (!editable || !bitmapValid) return;
    pendingLayersSaveAckRef.current = true;
    onSaveLayers(layersDraft.map((layer) => ({ ...layer })));
    setBitmapSavedNotice(true);
  }

  function handleRestoreSingle(): void {
    if (!editable) return;
    onSaveLayers(null);
    setBitmapSavedNotice(false);
  }

  function updateFrameDraft(patch: Partial<FrameAssetDraft>, recomputeEnd = false): void {
    setFrameDraft((prev) => {
      const next: FrameAssetDraft = { ...prev, ...patch };
      return recomputeEnd
        ? { ...next, end: computeDefaultEndFrame(next.types.length, next.columns, next.rows) }
        : next;
    });
    setFrameSavedNotice(false);
  }

  function handleAddFrame(): void {
    const type = decodeSelectValue(selectedFrameSource);
    if (!canAddFrame || !type) return;
    updateFrameDraft({ types: [...frameDraft.types, type] }, true);
  }

  function handleRemoveLastFrame(): void {
    if (!editable || frameDraft.types.length === 0) return;
    updateFrameDraft({ types: frameDraft.types.slice(0, -1) }, true);
  }

  function handleClearFrames(): void {
    if (!editable || frameDraft.types.length === 0) return;
    updateFrameDraft({ types: [] }, true);
  }

  function handleFrameNumericChange(
    key: "columns" | "rows" | "fps" | "start" | "end" | "cycles" | "stop",
    raw: string,
  ): void {
    const num = Number(raw);
    const recomputeEnd = key === "columns" || key === "rows";
    updateFrameDraft({ [key]: Number.isNaN(num) ? Number.NaN : num }, recomputeEnd);
  }

  function handleApplyFrames(): void {
    if (!editable || !frameValidation.ok) return;
    pendingFrameSaveAckRef.current = true;
    onSaveFrames(frameValidation.asset);
    setFrameSavedNotice(true);
  }

  function handleRemoveFrames(): void {
    if (!editable) return;
    onSaveFrames(null);
    setFrameSavedNotice(false);
  }

  return (
    <div className="flex flex-col gap-3" data-testid="bitmap-frame-editor-tab">
      <div
        className="ek-asset-alert ek-asset-alert--warning"
        data-testid="bitmap-compatibility-hint"
      >
        <Info className="size-4 shrink-0 mt-0.5" aria-hidden="true" />
        <span>{ma.bitmapCompatibilityHint}</span>
      </div>

      {/* Section 1: Bitmap Layers */}
      <section className="ek-asset-card" data-testid="bitmap-layers-section">
        <div className="ek-asset-card-head">
          <h3 className="ek-asset-card-title">
            <Layers className="size-3.5" aria-hidden="true" />
            <span>{ma.bitmapSectionTitle}</span>
          </h3>
          {node.bitmapLayers ? <Badge variant="live">{node.bitmapLayers.length}</Badge> : null}
        </div>

        <div className="flex flex-col gap-2">
          {layersDraft.map((layer, index) => (
            <div
              key={layer.role}
              className="ek-asset-bitmap-row"
              data-testid={`bitmap-layer-row-${layer.role}`}
            >
              <div className="ek-asset-bitmap-row-head">
                <div className="flex items-center gap-2">
                  <Badge variant="secondary" className="tabular-nums">
                    {index + 1}
                  </Badge>
                  <span className="font-semibold">{roleLabel(layer.role)}</span>
                </div>

                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 text-[11px] cursor-pointer">
                    <Switch
                      size="sm"
                      checked={layer.visible}
                      disabled={!editable}
                      aria-label={`${roleLabel(layer.role)} ${
                        layer.visible ? ma.bitmapVisible : ma.bitmapHidden
                      }`}
                      data-testid={`bitmap-visible-${layer.role}`}
                      onCheckedChange={(checked) => updateLayerVisible(index, checked)}
                    />
                    <span>{layer.visible ? ma.bitmapVisible : ma.bitmapHidden}</span>
                  </label>

                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!editable || index === 0}
                      aria-label={`${roleLabel(layer.role)} ${ma.bitmapMoveBack}`}
                      data-testid={`bitmap-move-back-${layer.role}`}
                      onClick={() => handleMoveLayer(index, -1)}
                    >
                      <ArrowUp className="size-3" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!editable || index === layersDraft.length - 1}
                      aria-label={`${roleLabel(layer.role)} ${ma.bitmapMoveForward}`}
                      data-testid={`bitmap-move-forward-${layer.role}`}
                      onClick={() => handleMoveLayer(index, 1)}
                    >
                      <ArrowDown className="size-3" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              </div>

              <div className="ek-asset-bitmap-controls">
                <Select
                  value={encodeSelectValue(layer.type)}
                  disabled={!editable}
                  onValueChange={(value) => updateLayerType(index, value)}
                >
                  <SelectTrigger
                    size="sm"
                    aria-label={roleLabel(layer.role)}
                    data-testid={`bitmap-select-${layer.role}`}
                  >
                    <SelectValue placeholder={ma.bitmapChooseImage} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={EMPTY_SELECT_VALUE}>{ma.bitmapChooseImage}</SelectItem>
                    {bitmapOptions.map((option) => (
                      <SelectItem
                        key={option.type}
                        value={option.type}
                        disabled={isBitmapLayerOptionDisabled(layer.role, option, sourceMaterial)}
                      >
                        {option.name} · {option.type}
                      </SelectItem>
                    ))}
                    {layer.type && !bitmapOptions.some((o) => o.type === layer.type) ? (
                      <SelectItem value={layer.type}>
                        {ma.bitmapMissing.replace("{type}", layer.type)}
                      </SelectItem>
                    ) : null}
                  </SelectContent>
                </Select>

                <div className="flex items-center gap-2 min-w-0">
                  <span className="ek-asset-hint shrink-0">{ma.bitmapOpacity}</span>
                  <Slider
                    className="flex-1"
                    min={0}
                    max={100}
                    step={1}
                    value={[Math.round(layer.opacity * 100)]}
                    disabled={!editable}
                    ariaLabel={`${roleLabel(layer.role)} ${ma.bitmapOpacity}`}
                    data-testid={`bitmap-opacity-${layer.role}`}
                    onValueChange={(values) => updateLayerOpacity(index, values)}
                  />
                  <span className="text-[11px] font-medium tabular-nums w-9 text-right">
                    {Math.round(layer.opacity * 100)}%
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>

        {!bitmapValid ? (
          <p className="ek-asset-hint" role="status">
            {ma.bitmapInvalidHint}
          </p>
        ) : bitmapSavedNotice ? (
          <div
            role="status"
            className="ek-asset-alert ek-asset-alert--success"
            data-testid="bitmap-saved-notice"
          >
            <CheckCircle2 className="size-3.5 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{ma.bitmapSavedNotice}</span>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div>
            {node.bitmapLayers ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="bitmap-restore-single"
                disabled={!editable}
                onClick={handleRestoreSingle}
              >
                <RotateCcw className="size-3.5" aria-hidden="true" />
                <span>{ma.bitmapRestoreSingle}</span>
              </Button>
            ) : null}
          </div>

          <Button
            type="button"
            size="sm"
            data-testid="bitmap-apply"
            disabled={!editable || !bitmapValid}
            onClick={handleApplyLayers}
          >
            {ma.bitmapApply}
          </Button>
        </div>
      </section>

      <Separator />

      {/* Section 2: Frame Animation Asset */}
      <section className="ek-asset-card" data-testid="frame-asset-section">
        <div className="ek-asset-card-head">
          <h3 className="ek-asset-card-title">
            <Film className="size-3.5" aria-hidden="true" />
            <span>{ma.frameSectionTitle}</span>
          </h3>
          {node.frameAsset ? (
            <Badge variant="live" className="tabular-nums">
              {node.frameAsset.fps} FPS
            </Badge>
          ) : null}
        </div>

        <p className="ek-asset-hint">{ma.frameHint}</p>

        <div className="flex flex-wrap items-end gap-2">
          <div className="ek-asset-field flex-1 min-w-44">
            <Label>{ma.frameImageLabel}</Label>
            <Select
              value={selectedFrameSource}
              disabled={!editable || bitmapOptions.length === 0}
              onValueChange={setSelectedFrameSource}
            >
              <SelectTrigger
                size="sm"
                data-testid="frame-source-select"
                aria-label={ma.frameImageLabel}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {bitmapOptions.map((option) => (
                  <SelectItem key={option.type} value={option.type}>
                    {option.name} · {option.type}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="frame-add"
            disabled={!canAddFrame}
            onClick={handleAddFrame}
          >
            <Plus className="size-3.5" aria-hidden="true" />
            <span>{ma.frameAdd}</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="frame-remove-last"
            disabled={!editable || frameDraft.types.length === 0}
            onClick={handleRemoveLastFrame}
          >
            {ma.frameRemoveLast}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="frame-clear"
            disabled={!editable || frameDraft.types.length === 0}
            onClick={handleClearFrames}
          >
            {ma.frameClear}
          </Button>
        </div>

        <div className="ek-asset-frame-chips" data-testid="frame-sequence-list">
          {frameDraft.types.length === 0 ? (
            <span className="ek-asset-hint">{ma.frameListEmpty}</span>
          ) : (
            frameDraft.types.map((frameType, index) => (
              <Badge key={`${frameType}-${index}`} variant="secondary" className="tabular-nums">
                {index + 1}. {frameType}
              </Badge>
            ))
          )}
        </div>

        <div className="ek-asset-field-grid ek-asset-field-grid--3">
          <div className="ek-asset-field">
            <Label htmlFor={`${idPrefix}-columns`}>{ma.frameColumns}</Label>
            <Input
              id={`${idPrefix}-columns`}
              type="number"
              min="1"
              size="sm"
              tabularNums
              data-testid="frame-columns"
              value={Number.isFinite(frameDraft.columns) ? String(frameDraft.columns) : ""}
              disabled={!editable}
              onChange={(event) => handleFrameNumericChange("columns", event.target.value)}
            />
          </div>
          <div className="ek-asset-field">
            <Label htmlFor={`${idPrefix}-rows`}>{ma.frameRows}</Label>
            <Input
              id={`${idPrefix}-rows`}
              type="number"
              min="1"
              size="sm"
              tabularNums
              data-testid="frame-rows"
              value={Number.isFinite(frameDraft.rows) ? String(frameDraft.rows) : ""}
              disabled={!editable}
              onChange={(event) => handleFrameNumericChange("rows", event.target.value)}
            />
          </div>
          <div className="ek-asset-field">
            <Label htmlFor={`${idPrefix}-fps`}>{ma.frameFps}</Label>
            <Input
              id={`${idPrefix}-fps`}
              type="number"
              min={MIN_FPS}
              max={MAX_FPS}
              step="any"
              size="sm"
              tabularNums
              data-testid="frame-fps"
              value={Number.isFinite(frameDraft.fps) ? String(frameDraft.fps) : ""}
              disabled={!editable}
              onChange={(event) => handleFrameNumericChange("fps", event.target.value)}
            />
          </div>

          <div className="ek-asset-field">
            <Label htmlFor={`${idPrefix}-start`}>{ma.frameStart}</Label>
            <Input
              id={`${idPrefix}-start`}
              type="number"
              min="1"
              size="sm"
              tabularNums
              data-testid="frame-start"
              value={Number.isFinite(frameDraft.start) ? String(frameDraft.start) : ""}
              disabled={!editable}
              onChange={(event) => handleFrameNumericChange("start", event.target.value)}
            />
          </div>
          <div className="ek-asset-field">
            <Label htmlFor={`${idPrefix}-end`}>{ma.frameEnd}</Label>
            <Input
              id={`${idPrefix}-end`}
              type="number"
              min="1"
              size="sm"
              tabularNums
              data-testid="frame-end"
              value={Number.isFinite(frameDraft.end) ? String(frameDraft.end) : ""}
              disabled={!editable}
              onChange={(event) => handleFrameNumericChange("end", event.target.value)}
            />
          </div>
          <div className="ek-asset-field">
            <Label htmlFor={`${idPrefix}-cycles`}>{ma.frameCycles}</Label>
            <Input
              id={`${idPrefix}-cycles`}
              type="number"
              min="0"
              size="sm"
              tabularNums
              data-testid="frame-cycles"
              value={Number.isFinite(frameDraft.cycles) ? String(frameDraft.cycles) : ""}
              disabled={!editable}
              onChange={(event) => handleFrameNumericChange("cycles", event.target.value)}
            />
          </div>

          <div className="ek-asset-field">
            <Label htmlFor={`${idPrefix}-stop`}>{ma.frameStop}</Label>
            <Input
              id={`${idPrefix}-stop`}
              type="number"
              min="0"
              size="sm"
              tabularNums
              data-testid="frame-stop"
              value={Number.isFinite(frameDraft.stop) ? String(frameDraft.stop) : ""}
              disabled={!editable}
              onChange={(event) => handleFrameNumericChange("stop", event.target.value)}
            />
          </div>
          <div className="ek-asset-field">
            <Label>{ma.frameDirection}</Label>
            <Select
              value={frameDraft.direction}
              disabled={!editable}
              onValueChange={(value) =>
                updateFrameDraft({
                  direction: value === "reverse" || value === "alternate" ? value : "forward",
                })
              }
            >
              <SelectTrigger size="sm" data-testid="frame-direction" aria-label={ma.frameDirection}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="forward">{ma.frameDirForward}</SelectItem>
                <SelectItem value="reverse">{ma.frameDirReverse}</SelectItem>
                <SelectItem value="alternate">{ma.frameDirAlternate}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {!frameValidation.ok ? (
          <p role="status" className="ek-asset-hint" data-testid="frame-validation-status">
            {ma.frameInvalidHint
              .replace("{min}", String(MIN_FPS))
              .replace("{max}", String(MAX_FPS))
              .replace("{maxFrames}", String(MAX_FRAMES))}
          </p>
        ) : frameSavedNotice ? (
          <div
            role="status"
            className="ek-asset-alert ek-asset-alert--success"
            data-testid="frame-saved-notice"
          >
            <CheckCircle2 className="size-3.5 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{ma.frameSavedNotice}</span>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div>
            {node.frameAsset ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="frame-remove"
                disabled={!editable}
                onClick={handleRemoveFrames}
              >
                <Trash2 className="size-3.5" aria-hidden="true" />
                <span>{ma.frameRemove}</span>
              </Button>
            ) : null}
          </div>

          <Button
            type="button"
            size="sm"
            data-testid="frame-apply"
            disabled={!editable || !frameValidation.ok}
            onClick={handleApplyFrames}
          >
            {ma.frameApply}
          </Button>
        </div>
      </section>
    </div>
  );
}
